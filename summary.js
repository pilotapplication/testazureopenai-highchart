// Summary and insights generation for ESG data visualization
const { OpenAI } = require('openai');

/**
 * Calculate basic statistics from processed data table
 */
function calculateDataStatistics(table, plan, originalData) {
  const stats = {
    totalRecords: table.length,
    uniqueValues: {},
    metrics: {},
    dateRange: null,
    companies: new Set(),
    runs: new Set()
  };

  if (table.length === 0) return stats;

  // Collect unique values for categorical data
  table.forEach(row => {
    Object.keys(row).forEach(key => {
      if (!stats.uniqueValues[key]) {
        stats.uniqueValues[key] = new Set();
      }
      stats.uniqueValues[key].add(row[key]);
    });
  });

  // Convert Sets to arrays and counts
  Object.keys(stats.uniqueValues).forEach(key => {
    const values = Array.from(stats.uniqueValues[key]);
    stats.uniqueValues[key] = {
      count: values.length,
      values: values.slice(0, 10) // Limit to first 10 for display
    };
  });

  // Calculate metric statistics (if y-axis is numeric)
  let yValues = [];
  if (table.length > 0) {
    // Try to find numeric values in the table
    const firstRow = table[0];
    
    // Check if 'y' property exists and is numeric
    if (typeof firstRow.y === 'number') {
      yValues = table.map(row => row.y).filter(v => typeof v === 'number' && !isNaN(v));
    } else {
      // Look for other numeric properties that might represent the metric values
      const numericKeys = Object.keys(firstRow).filter(key => 
        typeof firstRow[key] === 'number' && !isNaN(firstRow[key]) &&
        ['runsCount', 'metricsCount', 'totalEmissions', 'avgEmissionPerMetric', 'peopleCount'].includes(key)
      );
      
      if (numericKeys.length > 0) {
        // Use the first numeric key found (usually the main metric)
        const metricKey = numericKeys[0];
        yValues = table.map(row => row[metricKey]).filter(v => typeof v === 'number' && !isNaN(v));
      }
    }
    
    if (yValues.length > 0) {
      const total = yValues.reduce((a, b) => a + b, 0);
      stats.metrics = {
        total: total,
        average: total / yValues.length,
        min: Math.min(...yValues),
        max: Math.max(...yValues),
        count: yValues.length
      };
    }
  }

  // Extract date range from original data
  const dates = originalData.map(run => new Date(run.start_date)).filter(d => !isNaN(d));
  if (dates.length > 0) {
    stats.dateRange = {
      start: new Date(Math.min(...dates)).toISOString().split('T')[0],
      end: new Date(Math.max(...dates)).toISOString().split('T')[0]
    };
  }

  // Extract companies and runs info
  originalData.forEach(run => {
    stats.runs.add(run.name);
    if (run.esg_metrics) {
      run.esg_metrics.forEach(metric => {
        if (metric.company) stats.companies.add(metric.company);
      });
    }
  });

  stats.companies = Array.from(stats.companies);
  stats.runs = Array.from(stats.runs);

  return stats;
}

/**
 * Identify key insights and patterns in the data
 */
function identifyKeyInsights(table, stats, plan) {
  const insights = [];

  if (table.length === 0) {
    insights.push({
      type: 'warning',
      title: 'No Data Found',
      description: 'The query returned no results. Try adjusting your filters or query.'
    });
    return insights;
  }

  // Data volume insight
  if (stats.totalRecords > 0) {
    insights.push({
      type: 'info',
      title: 'Data Volume',
      description: `Analyzed ${stats.totalRecords} data points from ${stats.runs.length} runs across ${stats.companies.length} companies.`
    });
  }

  // Date range insight
  if (stats.dateRange) {
    insights.push({
      type: 'info',
      title: 'Time Period',
      description: `Data spans from ${stats.dateRange.start} to ${stats.dateRange.end}.`
    });
  }

  // Metric insights (for numeric data)
  if (stats.metrics && stats.metrics.count > 0) {
    const { total, average, min, max } = stats.metrics;
    
    insights.push({
      type: 'success',
      title: 'Key Metrics',
      description: `Total: ${total.toLocaleString()} | Average: ${average.toLocaleString(undefined, {maximumFractionDigits: 1})} | Range: ${min.toLocaleString()} - ${max.toLocaleString()}`
    });

    // Find top performers
    const sortedData = table
      .filter(row => typeof row.y === 'number')
      .sort((a, b) => b.y - a.y)
      .slice(0, 3);
    
    if (sortedData.length > 0) {
      const topItems = sortedData.map(row => `${row.x} (${row.y.toLocaleString()})`).join(', ');
      insights.push({
        type: 'highlight',
        title: 'Top Performers',
        description: `Highest values: ${topItems}`
      });
    }
  }

  // Distribution insights
  if (plan.groupBy && plan.groupBy.length > 0) {
    const groupField = plan.groupBy[0];
    if (stats.uniqueValues[groupField]) {
      insights.push({
        type: 'info',
        title: 'Distribution',
        description: `Data grouped by ${groupField} showing ${stats.uniqueValues[groupField].count} distinct categories.`
      });
    }
  }

  return insights;
}

/**
 * Generate actionable query recommendations based on the data and current query
 */
function generateRecommendations(plan, stats, insights, originalQuery) {
  const recommendations = [];

  // Time-based recommendations
  if (plan.x === 'time' && stats.dateRange) {
    recommendations.push({
      type: 'query',
      description: 'Analyze seasonal patterns in your data',
      query: `Show me ${plan.metrics?.[0] || 'emissions'} over time grouped by month`
    });
    recommendations.push({
      type: 'query', 
      description: 'Compare year-over-year performance',
      query: `Display ${plan.metrics?.[0] || 'emissions'} by year as a bar chart`
    });
  } else if (plan.x !== 'time') {
    // If not time-based, suggest time analysis
    recommendations.push({
      type: 'query',
      description: 'See how this data changes over time',
      query: `Show me ${plan.metrics?.[0] || 'total emissions'} over time as a line chart`
    });
  }

  // Grouping recommendations
  if (!plan.groupBy || plan.groupBy.length === 0) {
    recommendations.push({
      type: 'query',
      description: 'Break down by company performance',
      query: `Show me ${plan.metrics?.[0] || 'emissions'} by company as a bar chart`
    });
    recommendations.push({
      type: 'query',
      description: 'Compare different emission types',
      query: `Display ${plan.metrics?.[0] || 'emissions'} by emission type as a pie chart`
    });
  }

  // Metric-specific recommendations
  if (plan.metrics && plan.metrics.includes('tco2_emission')) {
    recommendations.push({
      type: 'query',
      description: 'Deep dive into emission scopes',
      query: 'Compare Scope 1, 2, and 3 emissions by company'
    });
    recommendations.push({
      type: 'query',
      description: 'Identify emission efficiency leaders',
      query: 'Show me average emissions per metric by company'
    });
  } else if (plan.metrics && plan.metrics.includes('runsCount')) {
    recommendations.push({
      type: 'query',
      description: 'Analyze processing efficiency',
      query: 'Show me total emissions by processed status'
    });
    recommendations.push({
      type: 'query',
      description: 'Track certification progress',
      query: 'Display runs count by certified status as a pie chart'
    });
  }

  // Chart type recommendations with queries
  const chartType = plan.chartType || 'column';
  if (chartType === 'pie' && stats.totalRecords > 10) {
    recommendations.push({
      type: 'query',
      description: 'Try a bar chart for better readability',
      query: originalQuery.replace(/pie chart/i, 'bar chart')
    });
  } else if (chartType === 'column' || chartType === 'bar') {
    recommendations.push({
      type: 'query', 
      description: 'Visualize as distribution',
      query: originalQuery.replace(/(bar chart|column chart)/i, 'pie chart')
    });
  }

  // Status-specific recommendations  
  if (plan.x === 'processed_status') {
    recommendations.push({
      type: 'query',
      description: 'Investigate error patterns by person',
      query: 'Show me runs with error status by person'
    });
    recommendations.push({
      type: 'query',
      description: 'Analyze processing bottlenecks over time',
      query: 'Display processed status distribution over time'
    });
  }

  // Company analysis recommendations
  if (plan.x === 'company' || (plan.groupBy && plan.groupBy.includes('company'))) {
    recommendations.push({
      type: 'query',
      description: 'Compare company performance over time',
      query: 'Show me top 10 companies emissions over time as a line chart'
    });
    recommendations.push({
      type: 'query',
      description: 'Benchmark against industry average',
      query: 'Display companies above and below average emissions'
    });
  } else {
    recommendations.push({
      type: 'query',
      description: 'See which companies drive these results',
      query: `Show me ${plan.metrics?.[0] || 'total emissions'} by company`
    });
  }

  // Data quality recommendations with queries
  if (stats.totalRecords < 10) {
    recommendations.push({
      type: 'query',
      description: 'Expand analysis to include more data',
      query: originalQuery.replace(/top \d+/i, 'all').replace(/last \d+/i, 'all')
    });
  }

  // Add discovery queries for comprehensive analysis
  recommendations.push({
    type: 'query',
    description: 'Explore overall ESG performance trends',
    query: 'Show me total emissions and runs count over time'
  });

  return recommendations.slice(0, 6); // Limit to 6 most relevant recommendations
}

/**
 * Generate AI-powered natural language insights
 */
async function generateAIInsights(client, deployment, table, stats, plan, originalQuery) {
  try {
    // Smart data sampling strategy
    let dataToSend = table;
    let dataNote = "";
    
    if (table.length > 20) {
      // For large datasets, send strategic sample
      const topItems = table.slice(0, 5); // Top 5
      const bottomItems = table.slice(-5); // Bottom 5  
      const middleStart = Math.floor(table.length * 0.4);
      const middleItems = table.slice(middleStart, middleStart + 5); // Middle sample
      
      dataToSend = [...topItems, ...middleItems, ...bottomItems];
      dataNote = `\nNote: Showing strategic sample of ${dataToSend.length} rows from ${table.length} total records (top 5, middle 5, bottom 5).`;
    } else if (table.length > 10) {
      // For medium datasets, send all but note it
      dataNote = `\nNote: Complete dataset of ${table.length} records included for full analysis.`;
    }
    
    const summaryPrompt = `Analyze this ESG data visualization and provide 3-4 concise business insights:

Query: "${originalQuery}"
Chart Type: ${plan.chartType || 'column'}
Metrics: ${plan.metrics?.join(', ') || 'count'}
Grouping: ${plan.groupBy?.join(', ') || 'none'}

Data Summary:
- Records: ${stats.totalRecords}
- Companies: ${stats.companies.length}
- Runs: ${stats.runs.length}
${stats.metrics && stats.metrics.average !== undefined ? `- Total Value: ${stats.metrics.total || 0}
- Average: ${stats.metrics.average.toFixed(1)}
- Range: ${stats.metrics.min || 0} - ${stats.metrics.max || 0}` : ''}

Chart Data:${dataNote}
${JSON.stringify(dataToSend, null, 2)}

Instructions: Focus on patterns, trends, outliers, and actionable business recommendations. Look for:
- Performance gaps between categories
- Unexpected patterns or outliers  
- Business risks or opportunities
- Comparative insights between groups

Provide insights in this JSON format:
{
  "insights": [
    {"type": "trend", "title": "Short Title", "description": "1-2 sentence insight"},
    {"type": "performance", "title": "Short Title", "description": "1-2 sentence insight"},
    {"type": "recommendation", "title": "Short Title", "description": "1-2 sentence actionable advice"}
  ]
}`;

    const response = await client.chat.completions.create({
      model: deployment,
      messages: [
        { role: 'system', content: 'You are an ESG data analyst. Provide concise, actionable business insights about environmental data. Focus on practical findings that business users can act on. Look for patterns, trends, performance gaps, and risks.' },
        { role: 'user', content: summaryPrompt }
      ],
      max_tokens: 800, // Increased for richer insights
      temperature: 0.3,
      response_format: { type: "json_object" }
    });

    const content = response.choices?.[0]?.message?.content;
    if (content) {
      const aiInsights = JSON.parse(content);
      return aiInsights.insights || [];
    }
  } catch (error) {
    console.error('AI insights generation failed:', error.message);
  }

  return [];
}

/**
 * Generate complete execution summary
 */
async function generateExecutionSummary(table, plan, originalData, originalQuery, client = null, deployment = null) {
  const stats = calculateDataStatistics(table, plan, originalData);
  const insights = identifyKeyInsights(table, stats, plan);
  const recommendations = generateRecommendations(plan, stats, insights, originalQuery);
  
  // Generate AI insights if client is available
  let aiInsights = [];
  if (client && deployment && table.length > 0) {
    aiInsights = await generateAIInsights(client, deployment, table, stats, plan, originalQuery);
  }

  return {
    overview: {
      query: originalQuery,
      chartType: plan.chartType || 'column',
      dataPoints: stats.totalRecords,
      timeRange: stats.dateRange
    },
    statistics: {
      companies: stats.companies.length,
      runs: stats.runs.length,
      metrics: stats.metrics
    },
    insights: [...insights, ...aiInsights],
    recommendations: recommendations,
    details: {
      groupBy: plan.groupBy || [],
      metrics: plan.metrics || [],
      filters: plan.filters || {},
      companies: stats.companies.slice(0, 10), // Limit for display
      runs: stats.runs.slice(0, 10)
    }
  };
}

module.exports = {
  calculateDataStatistics,
  identifyKeyInsights,
  generateRecommendations,
  generateAIInsights,
  generateExecutionSummary
};
