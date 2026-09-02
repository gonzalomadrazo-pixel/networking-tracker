import { useState } from 'react';
import {
  Alert,
  Anchor,
  Button,
  Card,
  Center,
  Container,
  PasswordInput,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { auth } from '../lib/authClient';

type Mode = 'signin' | 'signup';

export function AuthPage() {
  const [mode, setMode] = useState<Mode>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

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

      // Better Auth reports failures in the result rather than by throwing.
      if (result?.error) {
        setError(result.error.message ?? 'Could not sign you in. Check your details.');
      }
      // On success the useSession() subscription in App re-renders us away.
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
    <Container size={420} py={{ base: 40, sm: 80 }}>
      <Stack gap="lg">
        <Center>
          <Stack gap={4} align="center">
            <Title order={1} size="h2">
              Networking Tracker
            </Title>
            <Text c="dimmed" size="sm" ta="center">
              Keep track of the people you meet at Berkeley.
            </Text>
          </Stack>
        </Center>

        <Card withBorder radius="md" padding="lg">
          <form onSubmit={handleSubmit} noValidate>
            <Stack gap="md">
              <Title order={2} size="h4">
                {isSignUp ? 'Create your account' : 'Sign in'}
              </Title>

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
                placeholder="you@berkeley.edu"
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
        </Card>
      </Stack>
    </Container>
  );
}
