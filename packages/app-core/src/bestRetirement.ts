export const bestRetirement = (
  history: readonly { score: number; id?: string | undefined }[],
  id: string | undefined,
  score: number,
) => {
  if (!id || !history.some((h) => h.id === id)) return false;
  const others = history.filter((h) => h.id !== id);
  return others.length > 0 && others.every((h) => h.score < score);
};
