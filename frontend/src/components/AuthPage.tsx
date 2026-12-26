import { useState } from 'react';
import {
  Alert,
  Anchor,
  Button,
  PasswordInput,
  Stack,
  Text,
  TextInput,
  Title,
  useComputedColorScheme,
  useMantineColorScheme,
} from '@mantine/core';
import { auth } from '../lib/authClient';
import { MoonIcon, SunIcon } from './ui';

type Mode = 'signin' | 'signup';

export function AuthPage() {
  const [mode, setMode] = useState<Mode>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const { setColorScheme } = useMantineColorScheme();
  const computed = useComputedColorScheme('light');

  const isSignUp = mode === 'signup';

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if (!email.trim() || !password) {
      setError('Email and password are both required.');
      return;
    }
    if (isSignUp && password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const result = isSignUp
        ? await auth.signUp.email({
            email: email.trim(),
            password,
            name: name.trim() || email.trim(),
          })
        : await auth.signIn.email({ email: email.trim(), password });

      if (result?.error) {
        setError(result.error.message ?? 'Could not sign you in. Check your details.');
      }
    } catch {
      setError('Could not reach the authentication service. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  function switchMode() {
    setMode(isSignUp ? 'signin' : 'signup');
    setError(null);
  }

  return (
    <div className="nt-auth">
      <section className="nt-auth-hero">
        <div className="nt-brand" style={{ padding: 0 }}>
          <div className="nt-mark">P</div>
          <div>
            <div className="nt-brand-name">Pipeline</div>
            <div className="nt-brand-sub">MBA ETA Networking CRM</div>
          </div>
        </div>
        <div>
          <p className="nt-kicker">Search fund recruiting</p>
          <h1 className="nt-title" style={{ fontSize: 36, maxWidth: 420 }}>
            Track firms, people, and the next conversation.
          </h1>
          <p className="nt-subtitle" style={{ maxWidth: 420, fontSize: 15 }}>
            A private pipeline for ETA outreach: sourced intel, CPT flags, follow-ups, and the people
            who can open a door.
          </p>
        </div>
        <p className="nt-subtitle">Your rows stay yours. Postgres RLS enforces ownership.</p>
      </section>

      <section className="nt-auth-panel">
        <div className="nt-auth-card">
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
            <button
              className="nt-icon-btn"
              type="button"
              aria-label={computed === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              onClick={() => setColorScheme(computed === 'dark' ? 'light' : 'dark')}
            >
              {computed === 'dark' ? <SunIcon /> : <MoonIcon />}
            </button>
          </div>
          <form onSubmit={handleSubmit} noValidate>
            <Stack gap="md">
              <div>
                <Title order={1} size="h3">
                  {isSignUp ? 'Create your account' : 'Sign in'}
                </Title>
                <Text c="dimmed" size="sm" mt={4}>
                  {isSignUp ? 'Start a private recruiting pipeline.' : 'Welcome back to your pipeline.'}
                </Text>
              </div>

              {error && (
                <Alert color="red" variant="light" role="alert">
                  {error}
                </Alert>
              )}

              {isSignUp && (
                <TextInput
                  label="Name"
                  placeholder="Your name"
                  value={name}
                  onChange={(e) => setName(e.currentTarget.value)}
                  autoComplete="name"
                />
              )}

              <TextInput
                label="Email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.currentTarget.value)}
                autoComplete="email"
                required
              />

              <PasswordInput
                label="Password"
                placeholder={isSignUp ? 'At least 8 characters' : 'Your password'}
                value={password}
                onChange={(e) => setPassword(e.currentTarget.value)}
                autoComplete={isSignUp ? 'new-password' : 'current-password'}
                required
              />

              <Button type="submit" loading={submitting} fullWidth mt="xs">
                {isSignUp ? 'Create account' : 'Sign in'}
              </Button>

              <Text size="sm" ta="center" c="dimmed">
                {isSignUp ? 'Already have an account?' : 'New here?'}{' '}
                <Anchor component="button" type="button" size="sm" onClick={switchMode}>
                  {isSignUp ? 'Sign in' : 'Create one'}
                </Anchor>
              </Text>
            </Stack>
          </form>
        </div>
      </section>
    </div>
  );
}
