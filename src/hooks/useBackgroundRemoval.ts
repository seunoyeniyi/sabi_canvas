import { useCallback, useState } from 'react';

import type { ImageObject } from '@sabi-canvas/types/canvas-objects';
import { useSabiCanvasConfig } from '@sabi-canvas/contexts/SabiCanvasConfigContext';
import { removeBackgroundWithService } from '@sabi-canvas/lib/removeBackground';

type BackgroundRemovalStage = 'idle' | 'uploading' | 'processing' | 'done' | 'error';

interface BackgroundRemovalSuccess {
  resultUrl: string;
}

interface BackgroundRemovalError {
  message: string;
}

export const useBackgroundRemoval = () => {
  const [stage, setStage] = useState<BackgroundRemovalStage>('idle');
  const [error, setError] = useState<string | null>(null);
  const { proxy, cloudinaryCloudName, cloudinaryUploadPreset } = useSabiCanvasConfig();

  const removeBackground = useCallback(async (image: ImageObject): Promise<BackgroundRemovalSuccess | BackgroundRemovalError> => {
    setStage('uploading');
    setError(null);
    try {
      const resultUrl = await removeBackgroundWithService(image.src, { proxy, cloudinaryCloudName, cloudinaryUploadPreset }, () => setStage('processing'));
      setStage('done');
      return { resultUrl };
    } catch (caughtError) {
      const message = caughtError instanceof Error ? caughtError.message : 'Background removal failed.';
      setStage('error');
      setError(message);
      return { message };
    }
  }, [proxy, cloudinaryCloudName, cloudinaryUploadPreset]);

  const reset = useCallback(() => {
    setStage('idle');
    setError(null);
  }, []);

  return {
    error,
    isProcessing: stage === 'uploading' || stage === 'processing',
    removeBackground,
    reset,
    stage,
  };
};
