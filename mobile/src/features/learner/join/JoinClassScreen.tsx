import { router } from 'expo-router';
import { useState } from 'react';

import { Body, Button, ErrorText, Field, KeyValue, Loading } from '@/components/ui';
import { AuthPage } from '@/features/auth/AuthPage';
import { openAfterSignIn } from '@/lib/auth/after-sign-in';
import { useAuth } from '@/lib/auth/auth-context';

import { CODE_LENGTH, codeDigits, type JoinableClass, printedCode, useJoinableClass, useJoinClass } from './join-api';

const ASSIGNMENTS = '/learn/assignments';

/** What a teacher's join link or six-digit code opens: which class it is, and joining it. */
export function JoinClassScreen({ code: given }: { code?: string }) {
  const code = codeDigits(given ?? '');
  const { status } = useAuth();
  if (code.length !== CODE_LENGTH) return <EnterCode />;
  if (status === 'restoring') return <AuthPage title="Join a class"><Loading label="Opening the class" /></AuthPage>;
  if (status !== 'signedIn') return <SignInFirst code={code} />;
  return <JoinWithCode code={code} />;
}

function EnterCode() {
  const [typed, setTyped] = useState('');
  const digits = codeDigits(typed);
  const open = () => router.replace(`/join/${digits}`);
  return (
    <AuthPage title="Join a class" sub="Enter the 6-digit code your teacher shared with you.">
      <Field label="Class code" value={printedCode(digits)} onChangeText={setTyped} keyboardType="number-pad" placeholder="482 915" />
      <Button label="Continue" onPress={open} disabled={digits.length !== CODE_LENGTH} />
    </AuthPage>
  );
}

function SignInFirst({ code }: { code: string }) {
  const go = (path: '/sign-in' | '/sign-up') => {
    openAfterSignIn(`/join/${code}`);
    router.push(path);
  };
  return (
    <AuthPage title="Join a class" sub={`Class code ${printedCode(code)}`}>
      <Body>Sign in with your learner account to see the class and join it.</Body>
      <Button label="Sign in" onPress={() => go('/sign-in')} />
      <Button label="Create an account" variant="secondary" onPress={() => go('/sign-up')} />
    </AuthPage>
  );
}

function JoinWithCode({ code }: { code: string }) {
  const found = useJoinableClass(code, true);
  const join = useJoinClass(code);
  const another = <Button label="Use another code" variant="secondary" onPress={() => router.replace('/join')} />;
  if (found.isPending) return <AuthPage title="Join a class"><Loading label="Looking up the class" /></AuthPage>;
  if (found.isError) {
    return (
      <AuthPage title="Join a class" sub={`Class code ${printedCode(code)}`}>
        <ErrorText message={found.error.message} />
        <Button label="Try again" onPress={() => void found.refetch()} busy={found.isFetching} />
        {another}
      </AuthPage>
    );
  }
  const c = join.data ?? found.data;
  if (c.joined) {
    return (
      <AuthPage title="You’re in the class" sub="Work your teacher sets for it appears in your assignments.">
        <ClassFacts c={c} />
        <Button label="Open my assignments" onPress={() => router.replace(ASSIGNMENTS)} />
      </AuthPage>
    );
  }
  return (
    <AuthPage title="Join a class" sub={`Class code ${printedCode(code)}`}>
      <ClassFacts c={c} />
      {c.full ? <ErrorText message="This class is full. Ask your teacher to make room." /> : null}
      <ErrorText message={join.error?.message} />
      <Button label="Join class" onPress={() => join.mutate()} busy={join.isPending} disabled={c.full} />
      {another}
    </AuthPage>
  );
}

function ClassFacts({ c }: { c: JoinableClass }) {
  return (
    <KeyValue
      items={[
        { label: 'Class', value: c.title },
        { label: 'Teacher', value: c.teacher },
        { label: 'Subject', value: `${c.subject} · ${c.grade_level}` },
        { label: 'Term', value: c.term_title },
      ]}
    />
  );
}
