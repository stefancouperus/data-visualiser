// Historic written-answer collections store respondent details by the original
// column heading. Keep a reversible copy when a student narrows the survey.
export function surveySourceQuestion(d, survey) {
  if (d.openAnswers?.survey === survey.id) return d.openAnswers.field;
  if (d.kind !== "text" || (d.surveySource && d.surveySource !== survey.id))
    return "";
  return (
    survey.fields.find((f) => d.name === survey.name + " · " + f.label)?.id ||
    ""
  );
}

export function syncHistoricalSurveyGroups(project, survey) {
  const ids = survey.surveyWorkspace?.fields;
  if (!ids?.length) return;
  const selected = new Set(ids);
  for (const d of project.datasets) {
    if (
      (d.openAnswers && !d.openAnswers.snapshot) ||
      !surveySourceQuestion(d, survey)
    )
      continue;
    const names = new Map();
    for (const [index, f] of survey.fields.entries()) {
      for (const key of [
        f.raw,
        f.label,
        f.label + " (column " + (index + 1) + ")",
        d.openAnswers?.groups?.[f.id],
      ].filter(Boolean)) {
        names.set(key, (names.get(key) ?? true) && selected.has(f.id));
      }
    }
    const archived = d.inactiveSurveyGroups || Object.create(null);
    for (const [source, row] of Object.entries(d.metadata || {})) {
      for (const [key, value] of Object.entries(row)) {
        if (names.get(key) !== false) continue;
        const saved = Object.hasOwn(archived, source) ? archived[source] : {};
        Object.defineProperty(saved, key, {
          enumerable: true,
          writable: true,
          configurable: true,
          value,
        });
        Object.defineProperty(archived, source, {
          enumerable: true,
          writable: true,
          configurable: true,
          value: saved,
        });
        delete row[key];
      }
      if (!Object.hasOwn(archived, source)) continue;
      for (const [key, value] of Object.entries(archived[source])) {
        if (names.get(key) !== true) continue;
        Object.defineProperty(row, key, {
          enumerable: true,
          writable: true,
          configurable: true,
          value,
        });
        delete archived[source][key];
      }
      if (!Object.keys(archived[source]).length) delete archived[source];
    }
    if (Object.keys(archived).length) d.inactiveSurveyGroups = archived;
    else delete d.inactiveSurveyGroups;
  }
}
