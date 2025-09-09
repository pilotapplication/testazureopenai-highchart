const { z } = require("zod");

// This is the ONLY data context sent to the LLM.
const Catalog = {
  entity: "Run",
  fields: {
    start_date: { type: "date", semantics: "start" },
    name: { type: "string", semantics: "run_name" },
    people: { type: "array<string>", semantics: "assignees" },
    processed_status: { type: "enum", values: ["done","in progress","error","not started"] },
    certified_status: { type: "enum", values: ["done","in progress","not started"] },
    "esg_metrics.name": { type: "string" },
    "esg_metrics.tco2_emission": { type: "number", semantics: "emission_tco2" },
    "esg_metrics.company": { type: "string" },
    "esg_metrics.emission_type": { type: "enum", values: ["Scope 1","Scope 2","Scope 3"] }
  },
  limits: { maxSeries: 8, maxPointsPerSeries: 5000 }
};

const Plan = z.object({
  x: z.enum(["time","run","company","emission_type","processed_status","certified_status","person"]),
  timeBucket: z.enum(["month","week","day"]).optional(),
  filters: z.object({
    processed_status: z.array(z.enum(["done","in progress","error","not started"])).optional(),
    certified_status: z.array(z.enum(["done","in progress","not started"])).optional(),
    emission_type: z.array(z.enum(["Scope 1","Scope 2","Scope 3"])).optional(),
    company: z.array(z.string()).optional(),
    person: z.array(z.string()).optional(),
    startAfter: z.string().optional(),   // ISO date "YYYY-MM-DD"
    startBefore: z.string().optional()
  }).optional().default({}),
  groupBy: z.array(z.enum(["emission_type","company","processed_status","certified_status","person","run"])).optional().default([]),
  metrics: z.array(z.enum([
    "runsCount",
    "metricsCount",
    "totalEmissions",
    "avgEmissionPerMetric",
    "peopleCount"
  ])).min(1),
  stack: z.enum(["emission_type","company","processed_status","certified_status","person","run"]).optional(),
  sort: z.object({ by: z.enum(["x","value","time"]), dir: z.enum(["asc","desc"]) }).optional(),
  limit: z.number().int().min(1).max(50).optional()
});

const Output = z.object({
  plan: Plan,
  chartOptions: z.object({
    chart: z.any(),
    title: z.any(),
    xAxis: z.any(),
    yAxis: z.any(),
    series: z.array(z.any()).optional().default([]) // Make series optional with default empty array
  }),
  title: z.string().optional(),
  rationale: z.string().optional()
});

// Simple JSON Schema version (for Azure response_format)
const PlannerJSONSchema = {
  name: "PlannerOutput",
  strict: true,
  schema: {
    type: "object",
    required: ["plan","chartOptions"],
    properties: {
      plan: {
        type: "object",
        required: ["x","metrics"],
        properties: {
          x: { enum: ["time","run","company","emission_type","processed_status","certified_status","person"] },
          timeBucket: { enum: ["month","week","day"] },
          filters: {
            type: "object",
            properties: {
              processed_status: { type: "array", items: { enum: ["done","in progress","error","not started"] } },
              certified_status: { type: "array", items: { enum: ["done","in progress","not started"] } },
              emission_type: { type: "array", items: { enum: ["Scope 1","Scope 2","Scope 3"] } },
              company: { type: "array", items: { type: "string" } },
              person: { type: "array", items: { type: "string" } },
              startAfter: { type: "string" },
              startBefore: { type: "string" }
            },
            additionalProperties: false
          },
          groupBy: { type: "array", items: { enum: ["emission_type","company","processed_status","certified_status","person"] } },
          metrics: { type: "array", items: { enum: ["runsCount","metricsCount","totalEmissions","avgEmissionPerMetric","peopleCount"] } },
          stack: { enum: ["emission_type","company","processed_status","certified_status","person"] },
          sort: { type: "object", properties: { by: { enum:["x","value"] }, dir: { enum:["asc","desc"] } } },
          limit: { type: "integer", minimum: 1, maximum: 50 }
        },
        additionalProperties: false
      },
      chartOptions: {
        type: "object",
        required: ["chart","title","xAxis","yAxis","series"],
        properties: { chart: {}, title: {}, xAxis: {}, yAxis: {}, series: { type:"array" } },
        additionalProperties: true
      },
      title: { type: "string" },
      rationale: { type: "string" }
    },
    additionalProperties: false
  }
};

const plannerSystemPrompt = `
You are a visualization planner for ESG runs.
You NEVER use or request raw rows; you only receive a catalog of fields.
Given a user request and the catalog, return a single JSON object that conforms to the provided schema (plan + chartOptions).

Return EXACTLY this JSON structure:
{
  "plan": {
    "x": "time|run|company|emission_type|processed_status|certified_status|person",
    "timeBucket": "month|week|day" (optional, only if x=time),
    "filters": {} (optional object),
    "groupBy": [] (optional array),
    "metrics": ["runsCount|metricsCount|totalEmissions|avgEmissionPerMetric|peopleCount"] (required array),
    "stack": "emission_type|company|processed_status|certified_status|person" (optional),
    "sort": {"by": "x|value", "dir": "asc|desc"} (optional),
    "limit": number (optional)
  },
  "chartOptions": {
    "chart": {"type": "column|bar|line|pie|area|scatter"},
    "title": {"text": "Chart Title"},
    "xAxis": {"title": {"text": "X Axis Label"}, "categories": []},
    "yAxis": {"title": {"text": "Y Axis Label"}},
    "series": [],
    "plotOptions": {
      "pie": {"dataLabels": {"enabled": true, "format": "{point.name}: {point.percentage:.1f}%"}},
      "column": {"dataLabels": {"enabled": true}},
      "bar": {"dataLabels": {"enabled": true}},
      "line": {"dataLabels": {"enabled": false}},
      "series": {"dataLabels": {"enabled": true}}
    }
  },
  "title": "Brief title" (optional),
  "rationale": "Why this visualization" (optional)
}

Rules:
- x must be one of: time, run, company, emission_type, processed_status, certified_status, person
- If x=time, set timeBucket (month/week/day) sensibly
- metrics must be an array with at least one element
- groupBy must be an array (can be empty)
- filters must be an object (can be empty)
- series in chartOptions should be empty array [] - it will be populated later
- Use appropriate chart types: column/bar for comparisons, line for time series, pie for distributions, area for trends, scatter for correlations
- SUPPORTED CHART TYPES: column, bar, line, pie, area, scatter ONLY - do not use sankey, treemap, heatmap or other types
- ALWAYS include plotOptions with dataLabels enabled for better readability
- For pie charts, use format showing both name and percentage
- For bar/column charts, show the actual values

Return ONLY valid JSON. No extra text or markdown.
`.trim();

module.exports = {
  Catalog,
  Plan,
  Output,
  PlannerJSONSchema,
  plannerSystemPrompt
};
