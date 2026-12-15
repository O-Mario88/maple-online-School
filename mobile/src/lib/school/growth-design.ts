/**
 * School Growth (school admin › School Growth) on the Go API: the page's answer (GET /api/v1/schools/{school}/growth/)
 * mapped onto the shape the approved design draws, and the report it exports. The tabs, labels, icons and tones are
 * the design's; every figure, reason, section, insight and campaign is the API's. The API has already merged every
 * group under the minimum cohort into Other, so nothing here can single anyone out.
 */
import type { DesignCampaign } from '@/features/school/admissions/AdmissionsViews';
import type { GrowthData } from '@/features/school/growth/GrowthViews';
import type { components } from '@/lib/api/schema';
import { csv } from '@/lib/files/csv';
import type { IconName } from '@/lib/icons';
import { coverSource } from '@/lib/library/library';

import { termLabel } from './term-names';

type Page = components['schemas']['GrowthPage'];
type Growth = GrowthData['schoolGrowth'];
type Kpi = Growth['kpis'][number];

const TABS = ['Overview', 'Profile Performance', 'Recommendations', 'Admissions Conversions', 'Campaign Performance', 'Insights & Actions'];
const TAB_ICONS: readonly IconName[] = ['edit', 'building', 'cap', 'clipboard', 'image', 'sparkle'];
const KPIS: readonly (Omit<Kpi, 'now' | 'before' | 'key'> & { key: keyof Page['kpis'] })[] = [
  { key: 'views', label: 'Profile Views', icon: 'eye', tone: 'blue' },
  { key: 'impressions', label: 'Recommendation Impressions', icon: 'people', tone: 'purple' },
  { key: 'clicks', label: 'Recommendation Clicks', icon: 'pointer', tone: 'blue' },
  { key: 'likes', label: 'Likes', icon: 'heart', tone: 'red' },
  { key: 'saves', label: 'Saves', icon: 'bookmark', tone: 'green' },
  { key: 'comments', label: 'Comments (Approved)', icon: 'chat', tone: 'purple' },
];
/** The funnel's steps as the design names them, by the API's key. */
const FUNNEL: readonly { key: string; api: Page['funnel'][number]['key']; label: string }[] = [
  { key: 'impressions', api: 'impressions', label: 'Recommendation Impressions' },
  { key: 'visits', api: 'visits', label: 'Profile Visits' },
  { key: 'admissions', api: 'admissions_visits', label: 'Admissions Page Visits' },
  { key: 'started', api: 'started', label: 'Application Started' },
  { key: 'submitted', api: 'submitted', label: 'Application Submitted' },
  { key: 'enrolled', api: 'enrolled', label: 'Confirmed Enrolments' },
];
/** Other gathers the small groups; the design draws it with the "more" icon. */
const OTHER_ICON: IconName = 'more';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-11" as the chart labels it, "Nov". */
const monthLabel = (month: string): string => MONTHS[Number(month.slice(5, 7)) - 1] ?? month;

export interface GrowthDesign {
  growth: Growth;
  campaigns: DesignCampaign[];
  /** The months the trend charts, as the API names them ("2026-11"). */
  months: string[];
  /** The term shown, as the term picker names it, and each term's id by that name. */
  term: string;
  termIds: Readonly<Record<string, number>>;
}

export function growthDesign(p: Page, apiBase: string): GrowthDesign {
  const counts = new Map(p.funnel.map((f) => [f.key, f.count]));
  return {
    growth: {
      terms: p.terms.map((t) => termLabel(t.name)),
      tabs: TABS,
      tabIcons: TAB_ICONS,
      kpis: KPIS.map((k) => ({ ...k, ...p.kpis[k.key] })),
      uniqueVisitors: p.unique_visitors.now,
      funnel: FUNNEL.map((f) => ({ key: f.key, label: f.label, count: counts.get(f.api) ?? 0 })),
      trend: { labels: p.trend.map((m) => monthLabel(m.month)), views: p.trend.map((m) => m.views), applications: p.trend.map((m) => m.applications) },
      reasons: p.reasons.map((r) => ({ label: r.label, icon: (r.icon || OTHER_ICON) as IconName, count: r.count })),
      sections: p.sections.map((s) => ({ label: s.label, views: s.views })),
      insights: p.insights.map((i) => ({ done: i.done, text: i.text })),
    },
    campaigns: p.campaigns.map((c) => ({ ...c, id: String(c.id), photo: coverSource(c.photo, apiBase) })),
    months: p.trend.map((m) => m.month),
    term: termLabel(p.terms.find((t) => t.id === p.term)?.name ?? ''),
    termIds: Object.fromEntries(p.terms.map((t) => [termLabel(t.name), t.id])),
  };
}

/** The term's report as CSV: totals only, never a visitor. */
export function growthCsv(d: GrowthDesign): string {
  const g = d.growth;
  return csv([
    ['School Growth report'],
    ['Term', d.term],
    [],
    ['Measure', 'This term', 'Term before'],
    ...g.kpis.map((k) => [k.label, k.now, k.before]),
    ['Unique Profile Visitors', g.uniqueVisitors, ''],
    [],
    ['Admissions funnel', 'Count'],
    ...g.funnel.map((f) => [f.label, f.count]),
    [],
    ['Month', 'Profile Views', 'Applications'],
    ...d.months.map((m, i) => [m, g.trend.views[i], g.trend.applications[i]]),
    [],
    ['Recommendation reason', 'People'],
    ...g.reasons.map((r) => [r.label, r.count]),
    [],
    ['Profile section', 'Views'],
    ...g.sections.map((s) => [s.label, s.views]),
  ]);
}
