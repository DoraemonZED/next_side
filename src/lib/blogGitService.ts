import { createContentGitService } from './contentGitService';
import { runtimeDataDirectory } from '@/lib/runtimePaths';

export const blogGitService = createContentGitService('blog', runtimeDataDirectory('blog'));
