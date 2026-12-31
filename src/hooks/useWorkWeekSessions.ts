import {useEffect, useState} from 'react';
import {useIsFocused} from '@react-navigation/native';
import auth from '@react-native-firebase/auth';
import type {WorkSession} from '../types/workSession';
import {useWorkSessions} from '../components/work/WorkSessionProvider';
import {subscribeWorkSessions} from '../services/workSessionService';
import {canUseWorkRecords} from '../utils/workSessionFlow';
import {endOfWorkWeek, startOfWorkWeek} from '../utils/workWeek';

/** The signed-in user's sessions that started in the week containing `now`. */
export const useWorkWeekSessions = (now: number) => {
  const work = useWorkSessions();
  const focused = useIsFocused();
  const uid = work.uid;
  const available = !!uid && canUseWorkRecords(work.user);
  const weekStart = startOfWorkWeek(now);
  const key = `${uid}:${weekStart}`;
  const [data, setData] = useState<{
    key: string;
    sessions: WorkSession[] | null;
    error: string;
  }>({key: '', sessions: null, error: ''});

  useEffect(() => {
    if (!available || !focused || !uid) {
      return;
    }
    let alive = true;
    const owned = () => alive && auth().currentUser?.uid === uid;
    const unsubscribe = subscribeWorkSessions(
      {from: weekStart, to: endOfWorkWeek(weekStart)},
      sessions => {
        if (owned()) {
          setData({
            key,
            sessions: sessions.filter(s => s.cleanerId === uid),
            error: '',
          });
        }
      },
      () => {
        if (owned()) {
          setData(previous => ({
            key,
            sessions: previous.key === key ? previous.sessions : null,
            error: "Could not load this week's hours.",
          }));
        }
      },
    );
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [available, focused, uid, key, weekStart]);

  const mine = data.key === key;
  return {
    available,
    sessions: mine ? data.sessions : null,
    error: mine ? data.error : '',
  };
};
