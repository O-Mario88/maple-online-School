/**
 * Follow on a teacher's page (/@handle). In a real build a signed-in visitor's follow is kept by the API
 * (GET/PUT/DELETE /api/v1/storefronts/{handle}/follow/); a visitor who isn't signed in is asked to sign in.
 * The design build keeps it on screen only.
 */
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { api } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/auth-context';
import { toast } from '@/lib/toast';

const FOLLOW = '/api/v1/storefronts/{handle}/follow/';

export interface TeacherFollow {
  following: boolean;
  toggle: () => Promise<void>;
}

export function useTeacherFollow(handle: string, live: boolean): TeacherFollow {
  const { status } = useAuth();
  const [following, setFollowing] = useState(false);
  const signedIn = status === 'signedIn';

  useEffect(() => {
    if (!live || !signedIn) return;
    let current = true;
    void api.GET(FOLLOW, { params: { path: { handle } } }).then(({ data }) => {
      if (current && data) setFollowing(data.following);
    });
    return () => {
      current = false;
    };
  }, [handle, live, signedIn]);

  const toggle = useCallback(async () => {
    if (!live) {
      setFollowing((f) => !f);
      return;
    }
    if (!signedIn) {
      router.push('/sign-in');
      return;
    }
    const call = following ? api.DELETE : api.PUT;
    const { data, error } = await call(FOLLOW, { params: { path: { handle } } });
    if (error || !data) {
      toast("Couldn't update Follow. Please try again.");
      return;
    }
    setFollowing(data.following);
  }, [following, handle, live, signedIn]);

  return { following, toggle };
}
