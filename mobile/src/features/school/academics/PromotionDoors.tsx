/** Promotion's buttons in the calendar card, each for the person whose step it is, and the boxes they open. */
import { useState } from 'react';

import { PageButton } from '@/features/learner/activity/parts';
import { usePromotionOverview } from '@/features/promotion/promotion-api';

import { type AskedStep, useAskedStep } from './asked-step';
import { LaterChecksBox } from './LaterChecksBox';
import { AgreeBox, RequestsBox } from './PromotionChecks';
import { PromotionRulesBox } from './PromotionRulesBox';
import type { Structure } from './structure';

type Door = 'agree' | 'requests' | 'rules' | 'later';
const ASKED: Partial<Record<AskedStep, Door>> = { classes: 'agree', parents: 'requests' };

export function PromotionDoors({ school, s }: { school: number; s: Structure }) {
  const overview = usePromotionOverview(school);
  const [asked, done] = useAskedStep();
  const [picked, setOpen] = useState<Door | null>(null);
  const open = picked ?? (asked ? ASKED[asked] : undefined);
  const close = () => {
    setOpen(null);
    done();
  };
  const o = overview.data;
  if (!o) return null;
  const sent = o.can_agree ? o.reviews.filter((r) => r.status === 'sent') : [];
  return (
    <>
      {sent.length ? <PageButton label={`Check class recommendations (${sent.length})`} icon="check" look="quiet" block onPress={() => setOpen('agree')} /> : null}
      {o.requests > 0 ? <PageButton label={`Parents asking for a review (${o.requests})`} icon="chat" look="quiet" block onPress={() => setOpen('requests')} /> : null}
      {o.can_set_rules ? <PageButton label="Promotion rules" icon="settings" look="quiet" block onPress={() => setOpen('rules')} /> : null}
      {o.can_set_rules ? <PageButton label="Later checks" icon="calendar" look="quiet" block onPress={() => setOpen('later')} /> : null}
      {open === 'agree' && sent.length ? <AgreeBox school={school} reviews={sent} onClose={close} /> : null}
      {open === 'requests' && o.can_approve ? <RequestsBox school={school} onClose={close} /> : null}
      {open === 'rules' ? <PromotionRulesBox school={school} s={s} onClose={close} /> : null}
      {open === 'later' ? <LaterChecksBox school={school} onClose={close} /> : null}
    </>
  );
}
