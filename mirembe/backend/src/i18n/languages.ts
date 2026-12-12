/** Same primary language tags as the web app. Stored on submissions; never used as a status code. */
export const SUBMISSION_LANGUAGES = ['en', 'lg', 'nyn', 'teo', 'ach', 'sw'] as const;
export type SubmissionLanguage = (typeof SUBMISSION_LANGUAGES)[number];

export function submissionLanguage(value: string | undefined): SubmissionLanguage {
  const code = value?.toLowerCase().split('-')[0];
  return (SUBMISSION_LANGUAGES as readonly string[]).includes(code ?? '') ? (code as SubmissionLanguage) : 'en';
}

const NAMES: Record<SubmissionLanguage, string> = {
  en: 'English',
  lg: 'Luganda',
  nyn: 'Runyankole',
  teo: 'Ateso',
  ach: 'Acholi',
  sw: 'Swahili',
};

export const languageName = (code: string) => NAMES[submissionLanguage(code)];
