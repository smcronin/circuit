import { Platform } from 'react-native';
import { useUserStore } from '@/stores/useUserStore';
import { uuid } from '@/utils/uuid';

export const AI_FEATURES_AVAILABLE = true;
export const AI_PAUSED_MESSAGE = 'AI is currently unavailable. You can still save and edit your workouts.';

interface CompletionRequest {
  operation: 'workout' | 'metadata' | 'summary';
  prompt: string;
}

interface CompletionResponse {
  choices: { message?: { content?: string } }[];
}

const errors: Record<string, string> = {
  device_approval_required: 'Approve this device using the device code in the weight tracker, then try again.',
  ai_unconfigured: 'AI setup is still in progress. You can enter workout details manually.',
  provider_configuration: 'AI is paused until its spending limit and key expiry are verified.',
  rate_limited: 'AI is busy or today’s ten-request allowance is used. Please try again later.',
  budget_exhausted: 'The AI pilot allowance is used. Your workout can still be saved manually.',
  request_unavailable: 'This request is already processing or could not finish. Please try again later.',
  generation_failed: 'AI could not generate a complete result. Please try again or enter details manually.',
  invalid_request: 'This request is too large or incomplete. Please shorten the workout instructions.',
};

export async function requestAICompletion(request: CompletionRequest): Promise<CompletionResponse> {
  const profileId = useUserStore.getState().profile?.id;
  if (!profileId) throw new Error('Complete your profile before using AI.');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 55000);
  try {
    const response = await fetch(Platform.OS === 'web' ? '/api/ai' : 'https://circuit-five.vercel.app/api/ai', {
      method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...request, profileId, requestId: uuid() }), signal: controller.signal,
    });
    const data = await response.json();
    if (!response.ok) throw new Error(errors[data.error] || AI_PAUSED_MESSAGE);
    if (typeof data.choices?.[0]?.message?.content !== 'string') throw new Error(AI_PAUSED_MESSAGE);
    return data;
  } finally { clearTimeout(timeout); }
}
