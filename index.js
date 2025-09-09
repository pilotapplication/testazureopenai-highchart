// Simple Express server for Highchart generation with Azure OpenAI
require('dotenv').config();
const { OpenAI } = require('openai');
const express = require('express');
const path = require('path');
const fs = require('fs');
const { URL } = require('url');
const { Catalog, Output, PlannerJSONSchema, plannerSystemPrompt } = require('./schema');
const { runPlan, toSeries } = require('./engine');
const { generateExecutionSummary } = require('./summary');

const app = express();
const port = process.env.PORT || 3000;

const endpoint = process.env.AZURE_OPENAI_ENDPOINT;
const apiKey = process.env.AZURE_OPENAI_KEY;
const deployment = process.env.AZURE_OPENAI_DEPLOYMENT;

// Load fake data
let fakeData = [];
try {
  const dataPath = path.join(__dirname, 'fake_data.json');
  fakeData = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
  console.log(`Loaded ${fakeData.length} runs from fake_data.json`);
} catch (error) {
  console.error('Error loading fake_data.json:', error.message);
}

if (!endpoint || !apiKey || !deployment) {
  console.error('Missing environment variables. Copy .env.example to .env and set values.');
  process.exit(1);
}

// Middleware
app.use(express.json());
app.use(express.static(path.join(__dirname)));

// Serve HTML page
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// API endpoint to handle query
app.post('/generate-chart', async (req, res) => {
  const { query } = req.body;
  if (!query) {
    return res.status(400).json({ error: 'Query is required' });
  }

  try {
    // Extract baseURL
    let host = endpoint;
    try {
      const u = new URL(endpoint);
      if (u.pathname && u.pathname.includes('/openai')) {
        const pathParts = u.pathname.split('/');
        const openaiIndex = pathParts.indexOf('openai');
        if (openaiIndex !== -1) {
          const basePath = pathParts.slice(0, openaiIndex + 2).join('/');
          host = `${u.protocol}//${u.host}${basePath}`;
        }
      }
    } catch (_) {
      // keep endpoint as-is
    }

    const client = new OpenAI({ apiKey, baseURL: host });

    // Create system prompt with catalog instead of raw data
    const systemPromptWithCatalog = `${plannerSystemPrompt}

Data Catalog:
${JSON.stringify(Catalog, null, 2)}`;

    const response = await client.chat.completions.create({
      model: deployment,
      messages: [
        { role: 'system', content: systemPromptWithCatalog },
        { role: 'user', content: query }
      ],
      max_tokens: 1000,
      temperature: 0.2,
      response_format: { type: "json_object" }
    });

    const content = response.choices?.[0]?.message?.content;
    if (!content) {
      return res.status(500).json({ error: 'No response from OpenAI' });
    }

    let plannerOutput;
    try {
      plannerOutput = JSON.parse(content);
    } catch (e) {
      return res.status(500).json({ error: 'Invalid JSON from OpenAI' });
    }

    // Preprocess the response to fix common issues
    if (plannerOutput.plan) {
      // Ensure metrics is an array
      if (typeof plannerOutput.plan.metrics === 'string') {
        plannerOutput.plan.metrics = [plannerOutput.plan.metrics];
      }
      // Ensure groupBy is an array
      if (typeof plannerOutput.plan.groupBy === 'string') {
        plannerOutput.plan.groupBy = [plannerOutput.plan.groupBy];
      }
      // Fix groupBy field names (LLM sometimes uses catalog names)
      if (plannerOutput.plan.groupBy) {
        plannerOutput.plan.groupBy = plannerOutput.plan.groupBy.map(field => {
          if (field === 'esg_metrics.emission_type') return 'emission_type';
          if (field === 'esg_metrics.company') return 'company';
          return field;
        });
      }
      // Ensure filters is an object
      if (Array.isArray(plannerOutput.plan.filters)) {
        plannerOutput.plan.filters = {};
      }
      // Ensure filters exists
      if (!plannerOutput.plan.filters) {
        plannerOutput.plan.filters = {};
      }
      // Ensure groupBy exists
      if (!plannerOutput.plan.groupBy) {
        plannerOutput.plan.groupBy = [];
      }
      // Fix sort.by values
      if (plannerOutput.plan.sort?.by === 'time') {
        plannerOutput.plan.sort.by = 'x';
      }
      // Fix limit values that are too high
      if (plannerOutput.plan.limit && plannerOutput.plan.limit > 50) {
        plannerOutput.plan.limit = 50;
      }
      // Fix empty stack values
      if (plannerOutput.plan.stack === '') {
        delete plannerOutput.plan.stack;
      }
      // Fix empty sort objects
      if (plannerOutput.plan.sort && (!plannerOutput.plan.sort.by || !plannerOutput.plan.sort.dir)) {
        delete plannerOutput.plan.sort;
      }
    }

    // Ensure chartOptions.series exists
    if (plannerOutput.chartOptions && !plannerOutput.chartOptions.series) {
      plannerOutput.chartOptions.series = [];
    }

    // Debug: Log the raw response to understand the structure
    console.log('Raw LLM Response:', JSON.stringify(plannerOutput, null, 2));

    // Validate the response using Zod
    let validatedOutput;
    try {
      validatedOutput = Output.parse(plannerOutput);
    } catch (validationError) {
      console.error('Validation error:', validationError);
      // For now, let's continue with the raw response to see what we get
      console.log('Using raw response despite validation errors...');
      validatedOutput = plannerOutput;
    }

    // Execute the plan on local data
    const table = runPlan(validatedOutput.plan, fakeData);
    console.log('Execution results (first 3 rows):', JSON.stringify(table.slice(0, 3), null, 2));
    
    const series = toSeries(validatedOutput.plan, table);
    console.log('Generated series:', JSON.stringify(series, null, 2));
    
    // Update chart options with real data
    const finalChartOptions = {
      ...validatedOutput.chartOptions,
      series: series
    };

    // Ensure good default plotOptions for data labels
    if (!finalChartOptions.plotOptions) {
      finalChartOptions.plotOptions = {};
    }

    // Add data labels based on chart type
    const chartType = finalChartOptions.chart?.type || 'column';
    
    if (chartType === 'pie') {
      finalChartOptions.plotOptions.pie = {
        ...finalChartOptions.plotOptions.pie,
        dataLabels: {
          enabled: true,
          format: '{point.name}: {point.percentage:.1f}%',
          style: {
            fontSize: '12px'
          }
        },
        showInLegend: true
      };
    } else if (chartType === 'column' || chartType === 'bar') {
      finalChartOptions.plotOptions[chartType] = {
        ...finalChartOptions.plotOptions[chartType],
        dataLabels: {
          enabled: true,
          style: {
            fontSize: '11px'
          }
        }
      };
    } else if (chartType === 'line' || chartType === 'area') {
      finalChartOptions.plotOptions[chartType] = {
        ...finalChartOptions.plotOptions[chartType],
        dataLabels: {
          enabled: false // Usually too cluttered for line charts
        },
        marker: {
          enabled: true
        }
      };
    }

    // For categorical x-axis, set up categories properly
    if (validatedOutput.plan.x !== 'time' && table.length > 0) {
      const categories = [...new Set(table.map(r => r.x))];
      if (finalChartOptions.xAxis) {
        finalChartOptions.xAxis.categories = categories;
      } else {
        finalChartOptions.xAxis = { categories };
      }
    }

    // For time series, ensure proper datetime axis
    if (validatedOutput.plan.x === 'time') {
      if (finalChartOptions.xAxis) {
        finalChartOptions.xAxis.type = 'datetime';
        delete finalChartOptions.xAxis.categories; // Remove categories for datetime
      } else {
        finalChartOptions.xAxis = { type: 'datetime' };
      }
    }

    // Generate execution summary with AI insights
    const executionSummary = await generateExecutionSummary(
      table,
      validatedOutput.plan,
      fakeData,
      query,
      client,
      deployment
    );

    res.json({
      plan: validatedOutput.plan,
      chartOptions: finalChartOptions,
      title: validatedOutput.title,
      rationale: validatedOutput.rationale,
      dataCount: table.length,
      executionSummary
    });
  } catch (err) {
    console.error('Request failed:', err);
    res.status(500).json({ error: 'Failed to generate chart data' });
  }
});

app.listen(port, () => {
  console.log(`Server running at http://localhost:${port}`);
});
