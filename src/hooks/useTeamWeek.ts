import {useEffect, useState} from 'react';
import {subscribeTeamSessions} from '../services/teamService';
import type {WorkSession} from '../types/workSession';
import {endOfWorkWeek} from '../utils/workWeek';

/**
 * Live sessions of the owner's company for one week. Pass ownerId null to
 * stay idle (e.g. screen not focused). sessions is null until the first load.
 */
export const useTeamWeek = (
  ownerId: string | null | undefined,
  weekStart: number,
) => {
  const key = `${ownerId}:${weekStart}`;
  const [data, setData] = useState<{
    key: string;
    sessions: WorkSession[] | null;
    error: string;
  }>({key: '', sessions: null, error: ''});

  useEffect(() => {
    if (!ownerId) {
      return;
    }
    let alive = true;
    const stop = subscribeTeamSessions(
      ownerId,
      {from: weekStart, to: endOfWorkWeek(weekStart)},
      sessions => {
        if (alive) {
          setData({key, sessions, error: ''});
        }
      },
      error => {
        console.log('[useTeamWeek] listener failed', error);
        if (alive) {
          setData(previous => ({
            key,
            sessions: previous.key === key ? previous.sessions : null,
            error: "Could not load your team's hours.",
          }));
        }
      },
    );
    return () => {
      alive = false;
      stop();
    };
  }, [ownerId, weekStart, key]);

  const mine = data.key === key;
  return {sessions: mine ? data.sessions : null, error: mine ? data.error : ''};
};
