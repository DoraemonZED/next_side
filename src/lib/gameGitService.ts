import { createContentGitService } from './contentGitService';
import { runtimeDataDirectory } from '@/lib/runtimePaths';

export const gameGitService = createContentGitService('game', runtimeDataDirectory('game'));
