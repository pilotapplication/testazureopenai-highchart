// Execution engine that runs on your local JSON (never sent to LLM)

const startOf = (d, bucket) => {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  if (bucket === "week") x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); // Monday
  if (bucket === "month") x.setUTCDate(1);
  return x;
};

function flatten(runs) {
  const out = [];
  for (const r of runs) {
    // Create a separate row for each person in the run
    const people = r.people && r.people.length > 0 ? r.people : [null];
    
    for (const person of people) {
      const base = {
        start_date: r.start_date,
        run: r.name,
        person: person,
        processed_status: r.processed_status,
        certified_status: r.certified_status
      };
      
      if (!r.esg_metrics?.length) {
        out.push({ ...base, emission_type: null, company: null, tco2: null });
        continue;
      }
      for (const m of r.esg_metrics) {
        out.push({
          ...base,
          emission_type: m.emission_type ?? null,
          company: m.company ?? null,
          tco2: typeof m.tco2_emission === "number" ? m.tco2_emission : Number(m.tco2_emission) || 0
        });
      }
    }
  }
  return out;
}

function runPlan(plan, runs) {
  const rows = flatten(runs);

  const keep = rows.filter(r => {
    const iso = s => s;
    if (plan.filters?.processed_status && !plan.filters.processed_status.includes(r.processed_status)) return false;
    if (plan.filters?.certified_status && !plan.filters.certified_status.includes(r.certified_status)) return false;
    if (plan.filters?.emission_type && (!r.emission_type || !plan.filters.emission_type.includes(r.emission_type))) return false;
    if (plan.filters?.company && (!r.company || !plan.filters.company.includes(r.company))) return false;
    if (plan.filters?.person && (!r.person || !plan.filters.person.includes(r.person))) return false;
    if (plan.filters?.startAfter && iso(r.start_date) < plan.filters.startAfter) return false;
    if (plan.filters?.startBefore && iso(r.start_date) > plan.filters.startBefore) return false;
    return true;
  });

  const keyFor = r => {
    const parts = [];
    if (plan.x === "time") parts.push(startOf(new Date(r.start_date), plan.timeBucket ?? "month").toISOString());
    else if (plan.x === "run") parts.push(r.run);
    else if (plan.x === "company") parts.push(r.company ?? "Unknown");
    else if (plan.x === "emission_type") parts.push(r.emission_type ?? "Unknown");
    else if (plan.x === "processed_status") parts.push(r.processed_status);
    else if (plan.x === "certified_status") parts.push(r.certified_status);
    else if (plan.x === "person") parts.push(r.person ?? "Unknown");
    
    // Add groupBy values to the key
    for (const g of (plan.groupBy ?? [])) {
      if (g === "company") parts.push(r.company ?? "Unknown");
      else if (g === "emission_type") parts.push(r.emission_type ?? "Unknown");
      else if (g === "processed_status") parts.push(r.processed_status ?? "Unknown");
      else if (g === "certified_status") parts.push(r.certified_status ?? "Unknown");
      else if (g === "person") parts.push(r.person ?? "Unknown");
      else if (g === "run") parts.push(r.run ?? "Unknown");
      else parts.push("Unknown");
    }
    
    return parts.join("|");
  };

  const groups = new Map();
  const runsByGroup = new Map();

  for (const r of keep) {
    const k = keyFor(r);
    if (!groups.has(k)) {
      const xVal = k.split("|")[0];
      const by = {};
      let idx = 1; // Start after the x value
      for (const g of (plan.groupBy ?? [])) {
        if (g === "company") by[g] = r.company ?? "Unknown";
        else if (g === "emission_type") by[g] = r.emission_type ?? "Unknown";
        else if (g === "processed_status") by[g] = r.processed_status ?? "Unknown";
        else if (g === "certified_status") by[g] = r.certified_status ?? "Unknown";
        else if (g === "person") by[g] = r.person ?? "Unknown";
        else if (g === "run") by[g] = r.run ?? "Unknown";
        else by[g] = "Unknown";
        idx++;
      }
      groups.set(k, {
        x: xVal, by,
        runsCount: 0, metricsCount: 0, totalEmissions: 0, avgEmissionPerMetric: 0,
        peopleSet: new Set()
      });
      runsByGroup.set(k, new Set());
    }
    const g = groups.get(k);
    g.metricsCount += 1;
    g.totalEmissions += r.tco2 ?? 0;
    if (r.person) g.peopleSet.add(r.person);
    runsByGroup.get(k).add(r.run);
  }

  const out = Array.from(groups.entries()).map(([k, g]) => {
    g.runsCount = runsByGroup.get(k).size;
    g.peopleCount = g.peopleSet.size;
    g.avgEmissionPerMetric = g.metricsCount ? g.totalEmissions / g.metricsCount : 0;
    delete g.peopleSet;
    return g;
  });

  if (plan.sort) {
    const metric = plan.metrics[0];
    out.sort((a,b)=>{
      const va = plan.sort.by === "x" ? String(a.x) : a[metric];
      const vb = plan.sort.by === "x" ? String(b.x) : b[metric];
      return plan.sort.dir === "asc" ? (va>vb?1:-1) : (va<vb?1:-1);
    });
  } else if (plan.x === "time") {
    out.sort((a,b)=> String(a.x).localeCompare(String(b.x)));
  }

  return out;
}

function toSeries(plan, table) {
  // If we have groupBy, create separate series for each group
  if (plan.groupBy && plan.groupBy.length > 0) {
    const groupField = plan.groupBy[0]; // Use the first groupBy field
    const seriesMap = new Map();
    
    for (const row of table) {
      let groupValue;
      if (groupField === "company") groupValue = row.by?.company || "Unknown";
      else if (groupField === "emission_type") groupValue = row.by?.emission_type || "Unknown";
      else if (groupField === "processed_status") groupValue = row.by?.processed_status || "Unknown";
      else if (groupField === "certified_status") groupValue = row.by?.certified_status || "Unknown";
      else if (groupField === "person") groupValue = row.by?.person || "Unknown";
      else if (groupField === "run") groupValue = row.by?.run || "Unknown";
      else groupValue = "Unknown";
      
      if (!seriesMap.has(groupValue)) {
        seriesMap.set(groupValue, { name: groupValue, data: [] });
      }
      
      const metric = plan.metrics[0];
      seriesMap.get(groupValue).data.push([row.x, row[metric]]);
    }
    
    return Array.from(seriesMap.values());
  }
  
  // If we have stack but no groupBy, use the stack field (legacy behavior)
  if (plan.stack) {
    const key = plan.stack;
    const acc = new Map();
    for (const row of table) {
      let stackValue;
      if (key === "company" && row.by?.company) stackValue = row.by.company;
      else if (key === "emission_type" && row.by?.emission_type) stackValue = row.by.emission_type;
      else if (key === "processed_status" && row.by?.processed_status) stackValue = row.by.processed_status;
      else if (key === "certified_status" && row.by?.certified_status) stackValue = row.by.certified_status;
      else if (key === "person" && row.by?.person) stackValue = row.by.person;
      else if (key === "run" && row.by?.run) stackValue = row.by.run;
      else stackValue = "Unknown";
      
      if (!acc.has(stackValue)) acc.set(stackValue, { name: stackValue, data: [] });
      const metric = plan.metrics[0];
      acc.get(stackValue).data.push([row.x, row[metric]]);
    }
    return Array.from(acc.values());
  }
  
  // For simple charts (no groupBy, no stack), just return the metric as series name
  const metric = plan.metrics[0];
  return [{ 
    name: metric, 
    data: table.map(r => [r.x, r[metric]]) 
  }];
}

module.exports = {
  runPlan,
  toSeries
};
