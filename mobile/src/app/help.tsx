import { type Href, router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { Badge, Button, Card, EmptyState, Field, Grid, Loading, Row, Screen } from '@/components/ui';
import { Sheet, SheetButton } from '@/components/ui/Sheet';
import { type HelpArticle, type HelpTopic, helpFromSample, searchHelp, type ServiceRow, statusFromSample, whatsappNote } from '@/features/public/help/help';
import { useAskWhatsApp, useHelp } from '@/features/public/help/help-api';
import { useAuth } from '@/lib/auth/auth-context';
import { PreviewScreen, PublicFrame } from '@/features/preview/PreviewScreen';
import { mockData } from '@/lib/mock';
import { toast } from '@/lib/toast';
import { Maple } from '@/constants/maple';

const TITLE = 'Help';
const SUBTITLE = 'Answers for learners, parents, teachers and schools';

/** The help topics, filtered by the search box; each article opens with its answer. */
function HelpTopics({ topics }: { topics: readonly HelpTopic[] }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<HelpArticle | null>(null);
  const shown = searchHelp(topics, query);
  return (
    <>
      <Field label="Search help" placeholder="e.g. pay fees with MTN" value={query} onChangeText={setQuery} />
      {shown.length === 0 ? <EmptyState icon="search" title="No articles match" body="Try other words." /> : null}
      <Grid min={280}>
        {shown.map((h) => (
          <Card key={h.topic} title={h.topic} icon="flag">
            {h.articles.map((a) => (
              <Row key={a.title} icon="chat" title={a.title} onPress={() => setOpen(a)} />
            ))}
          </Card>
        ))}
      </Grid>
      <Sheet visible={open != null} title={open?.title ?? ''} onClose={() => setOpen(null)}>
        <Text style={styles.answer}>{open?.answer}</Text>
        {open?.href ? (
          <SheetButton
            primary
            label="Open it"
            onPress={() => {
              const href = open.href as Href;
              setOpen(null);
              router.push(href);
            }}
          />
        ) : null}
      </Sheet>
    </>
  );
}

/** The service status panel, one row a service. */
function ServiceStatus({ rows }: { rows: readonly ServiceRow[] }) {
  return (
    <Card title="Service status" icon="live">
      {rows.map((s) => (
        <Row key={s.service} icon={s.working ? 'check' : 'alert'} title={s.service} badge={<Badge label={s.state} tone={s.working ? 'good' : 'warning'} />} />
      ))}
    </Card>
  );
}

function WhatsAppButton({ onPress, busy = false }: { onPress: () => void; busy?: boolean }) {
  return <Button label="Chat with support on WhatsApp" icon="chat" variant="secondary" busy={busy} onPress={onPress} />;
}

/** A real build's WhatsApp button: asks support to message the account; a visitor signs in first. */
function LiveWhatsApp({ support }: { support: { reply: string; hours: string } }) {
  const { status } = useAuth();
  const ask = useAskWhatsApp();
  const press = () => {
    if (status !== 'signedIn') return router.push('/sign-in');
    ask.mutate(undefined, { onSuccess: () => toast(whatsappNote(support)), onError: (e) => toast(e.message) });
  };
  return <WhatsAppButton onPress={press} busy={ask.isPending} />;
}

/** A real build: the help, service status and WhatsApp support Maple posts, from the API. */
function LiveHelp() {
  const help = useHelp();
  return (
    <PublicFrame>
      <Screen title={TITLE} subtitle={SUBTITLE} width="wide">
        {help.data ? <HelpTopics topics={help.data.topics} /> : null}
        {help.data && help.data.status.length > 0 ? <ServiceStatus rows={help.data.status} /> : null}
        {help.data?.whatsapp ? <LiveWhatsApp support={help.data.whatsapp} /> : null}
        {help.isPending ? <Loading label="Loading help" /> : null}
        {help.isError ? (
          <EmptyState icon="alert" title="Help didn’t load" body="Check your connection and try again." action={<Button label="Try again" variant="secondary" onPress={() => void help.refetch()} />} />
        ) : null}
      </Screen>
    </PublicFrame>
  );
}

/** Inventory 14: help articles and live service status. */
export default function HelpScreen() {
  const sample = useMemo(() => mockData(), []);
  if (!sample) return <LiveHelp />;
  return (
    <PreviewScreen publicNav title={TITLE} subtitle={SUBTITLE}>
      {(m) => (
        <>
          <HelpTopics topics={helpFromSample(m.publicPages.help)} />
          <ServiceStatus rows={statusFromSample(m.publicPages.status)} />
          <WhatsAppButton onPress={() => toast(whatsappNote(m.publicPages.whatsappSupport))} />
        </>
      )}
    </PreviewScreen>
  );
}

const styles = StyleSheet.create({
  answer: { fontSize: 14, lineHeight: 21, color: Maple.body },
});
