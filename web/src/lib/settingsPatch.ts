type Values = Record<string, any>;
const pick = (source: Values | undefined, keys: string[]) =>
  Object.fromEntries(keys.filter((key) => source?.[key] !== undefined).map((key) => [key, source![key]]));

/** Each screen sends only the configuration it owns; the API deep-merges patches. */
export function settingsPatch(section: 'cloud' | 'notify' | 'agents' | 'models', values: Values): Values {
  if (section === 'cloud')
    return {
      aws: pick(values.aws, [
        'region',
        'profile',
        'accessKeyId',
        'secretAccessKey',
        'sessionToken',
        'bucket',
        'roleArn',
        'maxConcurrentInvocations',
      ]),
      notifications: pick(values.notifications, ['enabled', 'queueUrl', 'successTopicArn', 'errorTopicArn']),
      // Execution and model resources (concurrency, HF token) live on the base resources page
      ...pick(values, ['maxConcurrentTasks', 'hfToken']),
    };
  if (section === 'notify')
    return { notifications: pick(values.notifications, ['enabled', 'queueUrl', 'successTopicArn', 'errorTopicArn', 'browser']) };
  if (section === 'models')
    return {
      modules: Object.fromEntries(
        ['image', 'video', 'music']
          .filter((module) => values.modules?.[module])
          .map((module) => [
            module,
            pick(values.modules[module], ['provider', 'endpointName', 'prefix', 'expectedSeconds', 'maxParallel', 'scaleDownAfterMin']),
          ]),
      ),
    };
  return {
    ...pick(values, ['defaultAgentId', 'agentTimeoutSeconds', 'autoApproveStudioTools']),
    ...(Array.isArray(values.agents)
      ? {
          agents: values.agents.map(({ envList, ...agent }: any) => ({
            ...agent,
            args: agent.args ?? [],
            env: Array.isArray(envList)
              ? Object.fromEntries(envList.filter((entry) => entry?.key).map((entry) => [entry.key, entry.value ?? '']))
              : (agent.env ?? {}),
          })),
        }
      : {}),
  };
}
