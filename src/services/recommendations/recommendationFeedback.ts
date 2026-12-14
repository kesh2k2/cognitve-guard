export type FeedbackChoice = 'helpful' | 'not-relevant' | 'dismissed';
export type RecommendationFeedback = Readonly<
  Partial<Record<string, FeedbackChoice>>
>;

const idPattern = /^[a-z][a-z0-9-]{0,79}$/;
const choices: readonly unknown[] = ['helpful', 'not-relevant', 'dismissed'];

export function normalizeRecommendationFeedback(
  value: unknown,
): RecommendationFeedback {
  if (typeof value !== 'object' || value === null) return {};
  return Object.fromEntries(
    Object.entries(value)
      .filter(([id, choice]) => idPattern.test(id) && choices.includes(choice))
      .slice(0, 96),
  );
}
