const VALID_IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|gif|bmp|avif|svg|heic|heif|tiff?)$/i;
const UNSUPPORTED_FORMAT_MSG =
  'Este formato de foto não é suportado pelo navegador. Por favor, envie em JPG ou PNG.';

export function validateImageFile(file: File): void {
  const hasImageMime = Boolean(file.type && file.type.startsWith('image/'));
  const hasImageExt = VALID_IMAGE_EXT_REGEX.test(file.name || '');

  if (!hasImageMime && !hasImageExt) {
    throw new Error(
      'Formato de arquivo inválido. Selecione uma imagem válida (JPG, PNG, WebP, etc.).'
    );
  }
}

function isSvgFile(file: File): boolean {
  return file.type === 'image/svg+xml' || /\.svg$/i.test(file.name || '');
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo de imagem selecionado.'));
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Conteúdo de imagem inválido.'));
      }
    };
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error(UNSUPPORTED_FORMAT_MSG));
    img.onload = () => resolve(img);
    img.src = src;
  });
}

function createProportionalCanvas(img: HTMLImageElement, maxWidth: number): HTMLCanvasElement {
  const naturalWidth = img.naturalWidth || img.width;
  const naturalHeight = img.naturalHeight || img.height;

  let targetWidth = naturalWidth;
  let targetHeight = naturalHeight;

  if (maxWidth > 0 && targetWidth > maxWidth) {
    targetHeight = Math.max(1, Math.round((targetHeight * maxWidth) / targetWidth));
    targetWidth = maxWidth;
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, targetWidth);
  canvas.height = Math.max(1, targetHeight);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Não foi possível inicializar o processamento de imagem no navegador.');
  }

  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/**
 * Converte e comprime qualquer arquivo de imagem suportado para Base64 WebP,
 * redimensionando proporcionalmente quando exceder `maxWidth`.
 */
export async function convertImageToWebP(
  file: File,
  maxWidth = 1200,
  quality = 0.8
): Promise<string> {
  validateImageFile(file);

  const dataUrl = await readFileAsDataUrl(file);

  try {
    const img = await loadImage(dataUrl);
    const naturalWidth = img.naturalWidth || img.width;
    const naturalHeight = img.naturalHeight || img.height;

    if (!naturalWidth || !naturalHeight) {
      if (isSvgFile(file)) {
        return dataUrl;
      }
      throw new Error(UNSUPPORTED_FORMAT_MSG);
    }

    const canvas = createProportionalCanvas(img, maxWidth);
    const webpDataUrl = canvas.toDataURL('image/webp', quality);

    if (webpDataUrl.startsWith('data:image/webp')) {
      return webpDataUrl;
    }

    // Fallback seguro caso o navegador não suporte codificação WebP
    const jpegFallback = canvas.toDataURL('image/jpeg', quality);
    return jpegFallback || dataUrl;
  } catch (err) {
    // Se já for WebP pequeno válido e houver falha pontual de canvas, preserva com segurança
    if (file.type === 'image/webp' && file.size <= 250 * 1024) {
      return dataUrl;
    }
    if (err instanceof Error) {
      throw err;
    }
    throw new Error(UNSUPPORTED_FORMAT_MSG);
  }
}

/**
 * Converte e comprime qualquer arquivo de imagem suportado para um Blob WebP,
 * ideal para upload direto em storage (ex.: Supabase Storage).
 */
export async function convertImageToWebPBlob(
  file: File,
  maxWidth = 1200,
  quality = 0.8
): Promise<Blob> {
  validateImageFile(file);

  const dataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(dataUrl);
  const naturalWidth = img.naturalWidth || img.width;
  const naturalHeight = img.naturalHeight || img.height;

  if (!naturalWidth || !naturalHeight) {
    if (isSvgFile(file)) {
      return file;
    }
    throw new Error(UNSUPPORTED_FORMAT_MSG);
  }

  const canvas = createProportionalCanvas(img, maxWidth);

  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
          return;
        }
        canvas.toBlob(
          (fallbackBlob) => {
            resolve(fallbackBlob || file);
          },
          'image/jpeg',
          quality
        );
      },
      'image/webp',
      quality
    );
  });
}
