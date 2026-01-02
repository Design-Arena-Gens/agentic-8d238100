import { NextResponse } from 'next/server';
import { generateVideo } from '@/lib/providers';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { prompt, model, aspectRatio, duration, stylePreset } = body ?? {};

    if (!prompt || typeof prompt !== 'string') {
      return NextResponse.json({ message: 'Prompt is required' }, { status: 400 });
    }

    if (model !== 'veo-3' && model !== 'sora-2') {
      return NextResponse.json({ message: 'Invalid model selection' }, { status: 400 });
    }

    const payload = await generateVideo({
      prompt,
      model,
      aspectRatio: typeof aspectRatio === 'string' ? aspectRatio : '16:9',
      duration: typeof duration === 'number' ? duration : 10,
      stylePreset: typeof stylePreset === 'string' ? stylePreset : 'Cinematic Realism',
    });

    return NextResponse.json({
      videoUrl: payload.videoUrl,
      thumbUrl: payload.thumbUrl,
      jobId: payload.providerJobId,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected provider error';
    return NextResponse.json({ message }, { status: 500 });
  }
}
