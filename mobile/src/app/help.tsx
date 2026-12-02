import { type Href, router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { Badge, Button, Card, EmptyState, Field, Grid, Loading, Row, Screen } from '@/components/ui';
import { Sheet, SheetButton } from '@/components/ui/Sheet';
import { type HelpArticle, type HelpTopic, helpFromSample, searchHelp } from '@/features/public/help/help';
import { useHelp } from '@/features/public/help/help-api';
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

/** A real build: the help Maple wrote, from the API. Service status and WhatsApp chat wait for real sources. */
function LiveHelp() {
  const help = useHelp();
  return (
    <PublicFrame>
      <Screen title={TITLE} subtitle={SUBTITLE} width="wide">
        {help.data ? <HelpTopics topics={help.data} /> : null}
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
          <Card title="Service status" icon="live">
            {m.publicPages.status.map((s) => (
              <Row key={s.service} icon={s.state === 'Working' ? 'check' : 'alert'} title={s.service} badge={<Badge label={s.state} tone={s.state === 'Working' ? 'good' : 'warning'} />} />
            ))}
          </Card>
          <Button label="Chat with support on WhatsApp" icon="chat" variant="secondary" onPress={() => toast('Support will message you on WhatsApp within an hour (8am to 8pm EAT).')} />
        </>
      )}
    </PreviewScreen>
  );
}

const styles = StyleSheet.create({
  answer: { fontSize: 14, lineHeight: 21, color: Maple.body },
});
