import { useCallback, useEffect, useRef, useState } from 'react';
import { AuthenticationStates, UseLoginReturnType } from '../types';
import User from '../types/User';
import axios from 'axios';
import { apiBaseUrl } from '../config';
import { registerUser } from '../apiCalls/register';
import { RegisterBody } from '../types/RegisterBody';

/**
 * Creates an anonymous guest player. No sign-in screen is shown: every visitor
 * automatically gets a persistent player account stored in localStorage.
 */
function createGuestAccount(): RegisterBody {
  const id =
    Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
  return {
    playerTag: `Guest${id}`,
    email: `guest-${id}@pokemongo.local`,
    password: `guest-${id}-${Math.random().toString(36).slice(2)}`,
    image: '',
    role: 'player'
  };
}

export default function useLogin(): UseLoginReturnType {
  const [token, setTokenLocally] = useState<string | null>(() =>
    localStorage.getItem('token')
  );
  const [user, setUser] = useState<User | null>(null);
  const [authentication, setAuthentication] = useState<AuthenticationStates>(
    AuthenticationStates.VERIFYING_AUTH
  );
  const bootstrapped = useRef(false);

  const setToken = useCallback((newToken: string | null) => {
    if (newToken) {
      localStorage.setItem('token', newToken);
    } else {
      localStorage.removeItem('token');
    }
    setTokenLocally(newToken);
  }, []);

  useEffect(() => {
    if (bootstrapped.current) return;
    bootstrapped.current = true;

    (async () => {
      // Restore the existing session, if any.
      if (token) {
        try {
          const res = await axios.get(apiBaseUrl + '/user/me', {
            headers: { Authorization: `Bearer ${token}` }
          });
          const me = res.data as User;
          setUser(me);
          setAuthentication(
            me.playerTag !== null && me.playerTag !== undefined
              ? AuthenticationStates.AUTHORIZED
              : AuthenticationStates.ADMIN
          );
          return;
        } catch (error: unknown) {
          const status = (error as { response?: { status?: number } })?.response
            ?.status;
          if (status !== 401) {
            // Network/server problem: keep the token and retry on next load.
            setAuthentication(AuthenticationStates.NOT_LOGGED_IN);
            return;
          }
          // Expired or invalid token: fall through and create a fresh account.
        }
      }

      // No session: silently provision a guest player.
      try {
        const res = await registerUser(createGuestAccount());
        if (res.error) throw new Error(res.error.message);
        setToken(res.token);
        setUser(res.user as User);
        setAuthentication(
          res.user?.playerTag !== null && res.user?.playerTag !== undefined
            ? AuthenticationStates.AUTHORIZED
            : AuthenticationStates.ADMIN
        );
      } catch {
        setAuthentication(AuthenticationStates.NOT_LOGGED_IN);
      }
    })();
  }, [token, setToken]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'token') {
        setTokenLocally(event.newValue);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  return { authentication, setToken, user, setUser, token };
}
