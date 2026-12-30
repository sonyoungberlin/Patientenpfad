export function processCategories(refs: readonly { checkpointId: string; group?: string | null }[], checkpointIds?: readonly string[]): string[] {
  const included = checkpointIds && new Set(checkpointIds);
  return [...new Set(refs.flatMap(({ checkpointId, group }) => group && (!included || included.has(checkpointId)) ? [group] : []))];
}