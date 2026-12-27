import { startContainers } from './setup-containers';

export default async function globalSetup(): Promise<void> {
  await startContainers();
}
