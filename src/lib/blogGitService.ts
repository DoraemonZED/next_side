import { createContentGitService, contentGitFailureReason } from './contentGitService';
import { runtimeDataDirectory } from '@/lib/runtimePaths';

export const blogGitService = createContentGitService('blog', runtimeDataDirectory('blog'));
export const blogGitFailureReason = contentGitFailureReason;
