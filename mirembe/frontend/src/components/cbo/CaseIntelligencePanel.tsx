import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { ErrorState } from '@/components/common/ErrorState';
import { useActionMutation } from '@/hooks/useActionMutation';
import { useLanguage } from '@/i18n/LanguageProvider';
import { translateText } from '@/i18n/translate';
import { intelligenceService, type CaseQuestion, type StoredRecommendation } from '@/services/intelligenceService';

/** Case questions, stored recommendations and counts for one support request. Nothing here sends a referral. */
export function CaseIntelligencePanel({ requestId, canManage }: { requestId: string; canManage: boolean }) {
  const language = useLanguage();
  const [question, setQuestion] = useState<CaseQuestion | undefined>();
  const [correction, setCorrection] = useState('');
  const [summaryId, setSummaryId] = useState<string | null>(null);
  const assistant = useQuery({
    queryKey: ['case-assistant', requestId, question],
    queryFn: () => intelligenceService.assistant(requestId, question),
  });
  const impact = useQuery({ queryKey: ['case-impact', requestId], queryFn: () => intelligenceService.impact(requestId) });
  const summarise = useActionMutation({
    mutationFn: () => intelligenceService.summarise(requestId),
    success: (row) => (row.summary ? 'Summary stored' : 'Case facts stored'),
    successDescription: (row) => (row.summary ? undefined : 'No language model is configured, so no generated paragraph was added.'),
    onSuccess: (row) => setSummaryId(row.id),
  });
  const correct = useActionMutation({
    mutationFn: () => intelligenceService.correctSummary(summaryId!, correction.trim()),
    success: 'Correction saved',
  });
  const recommend = useActionMutation({
    mutationFn: () => intelligenceService.recommend(requestId),
    success: 'Recommendations stored',
    invalidate: [['case-recommendations', requestId]],
  });
  const review = useActionMutation({
    mutationFn: (input: { id: string; selected?: boolean; feedback?: 'HELPFUL' | 'NOT_HELPFUL' | 'OVERRIDDEN' }) =>
      intelligenceService.reviewRecommendation(input.id, input),
    success: 'Recommendation updated',
  });

  return (
    <>
      <SectionCard title="Case assistant" description="Answers come from this request’s records. They do not accept, decline or close anything.">
        {assistant.isError ? <ErrorState error={assistant.error} onRetry={() => void assistant.refetch()} /> : (
          <div className="space-y-3">
            <p className="text-sm text-ink-muted">{assistant.data?.advisory}</p>
            {language !== 'en' && <p className="text-sm text-ink-muted">{translateText('A generated summary is not a legal or medical translation. Names, dates, numbers and reference numbers should stay as written. Check the original records.')}</p>}
            <div className="flex flex-wrap gap-2">
              {assistant.data?.questions.map((item) => (
                <Button key={item.id} type="button" size="sm" variant={question === item.id ? 'default' : 'outline'} onClick={() => setQuestion(item.id)}>{item.prompt}</Button>
              ))}
            </div>
            {assistant.data?.answer && <p className="text-sm">{assistant.data.answer.text}</p>}
            {canManage && (
              <div className="space-y-2 border-t border-mist-200 pt-3">
                <Button type="button" size="sm" variant="outline" onClick={() => summarise.mutate()} disabled={summarise.isPending}>Summarise from records</Button>
                {summarise.data && <p className="text-sm">{summarise.data.summary ?? 'No generated summary. The stored facts are the case records.'}</p>}
                {summaryId && (
                  <div className="space-y-2">
                    <Textarea value={correction} onChange={(event) => setCorrection(event.target.value)} rows={3} maxLength={4000} placeholder="Correct the summary" />
                    <Button type="button" size="sm" variant="outline" disabled={correction.trim().length < 1 || correct.isPending} onClick={() => correct.mutate()}>Save correction</Button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </SectionCard>
      <SectionCard title="Provider recommendations" description="Ranked from verification, category, district and reported capacity. Selecting one does not send a referral." action={canManage ? <Button type="button" size="sm" variant="outline" onClick={() => recommend.mutate()} disabled={recommend.isPending}>Find providers</Button> : undefined}>
        <RecommendationList items={recommend.data?.items} onReview={canManage ? (input) => review.mutate(input) : undefined} />
        {recommend.data && recommend.data.items.length === 0 && <p className="text-sm text-ink-muted">No verified provider matched this request.</p>}
      </SectionCard>
      <SectionCard title="Assistance recorded on this request" description="Each number uses the definition under it. People supported are counted once, from the latest confirmed outcome.">
        {impact.isError ? <ErrorState error={impact.error} onRetry={() => void impact.refetch()} /> : impact.data && (
          <dl className="grid gap-3 sm:grid-cols-2">
            <ImpactItem label="People in the request" value={impact.data.requestedPeople} definition={impact.data.definitions.requestedPeople} />
            <ImpactItem label="Referrals" value={impact.data.referrals} definition={impact.data.definitions.referrals} />
            <ImpactItem label="Accepted" value={impact.data.accepted} definition={impact.data.definitions.accepted} />
            <ImpactItem label="Interventions started" value={impact.data.interventionsStarted} definition={impact.data.definitions.interventionsStarted} />
            <ImpactItem label="Interventions completed" value={impact.data.interventionsCompleted} definition={impact.data.definitions.interventionsCompleted} />
            <ImpactItem label="People supported" value={impact.data.peopleSupported} definition={impact.data.definitions.peopleSupported} />
          </dl>
        )}
      </SectionCard>
    </>
  );
}

function ImpactItem({ label, value, definition }: { label: string; value: number | null; definition: string }) {
  return (
    <div>
      <dt className="text-sm font-medium">{label}</dt>
      <dd className="text-lg font-semibold tabular">{value === null ? 'Not recorded' : value}</dd>
      <p className="text-xs text-ink-muted">{definition}</p>
    </div>
  );
}

function RecommendationList({ items, onReview }: { items?: StoredRecommendation[]; onReview?: (input: { id: string; selected?: boolean; feedback?: 'HELPFUL' | 'NOT_HELPFUL' | 'OVERRIDDEN' }) => void }) {
  if (!items?.length) return null;
  return (
    <ul className="divide-y divide-mist-200">
      {items.map((item) => (
        <li key={item.id} className="space-y-1 py-3 text-sm">
          <p className="font-medium">{item.provider.name} <span className="font-normal text-ink-muted">score {item.score}</span></p>
          <p>{item.explanation}</p>
          {item.rejectionReasons.length > 0 && <p className="text-ink-muted">Not counted as ready: {item.rejectionReasons.join('. ')}</p>}
          {onReview && (
            <div className="flex flex-wrap gap-2 pt-1">
              <Button type="button" size="sm" variant="outline" onClick={() => onReview({ id: item.id, selected: true })}>Select</Button>
              <Button type="button" size="sm" variant="outline" onClick={() => onReview({ id: item.id, feedback: 'NOT_HELPFUL' })}>Not helpful</Button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
