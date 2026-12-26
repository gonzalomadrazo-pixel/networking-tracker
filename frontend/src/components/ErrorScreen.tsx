import { Alert, Code, Stack, Text, Title } from '@mantine/core';

/**
 * Last-resort screen for errors that make the app unusable — currently a
 * missing or malformed environment variable. Rendering something readable
 * beats a blank page with an error only in the console.
 */
export function ErrorScreen({ error }: { error: Error }) {
  const isConfig = error.name === 'ConfigError';

  return (
    <div className="nt-auth-panel" style={{ minHeight: '100vh' }}>
      <div className="nt-auth-card">
        <Stack gap="md">
          <Title order={1} size="h3">
            {isConfig ? 'Configuration problem' : 'Something went wrong'}
          </Title>
          <Alert color="red" variant="light" role="alert">
            <Text size="sm">{error.message}</Text>
          </Alert>
          {isConfig && (
            <Text size="sm" c="dimmed">
              Copy <Code>.env.example</Code> to <Code>.env</Code> in the <Code>frontend/</Code> folder
              and fill in the values from your Neon project, then restart the dev server.
            </Text>
          )}
        </Stack>
      </div>
    </div>
  );
}
