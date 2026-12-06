// ─── ضغط وتصغير الصور قبل التخزين لتوفير مساحة قاعدة البيانات ───
// يحوّل أي صورة مرفوعة (حتى عدة ميغابايت) إلى صورة JPEG مصغّرة (~50–100 كيلوبايت)
// مع الحفاظ على وضوح مقبول للعرض في التطبيق والوصولات.

export interface CompressOptions {
  maxSize?: number;   // أقصى بُعد (عرض أو ارتفاع) بالبكسل
  quality?: number;   // جودة JPEG بين 0 و 1
}

const DEFAULTS: Required<CompressOptions> = {
  maxSize: 800,
  quality: 0.7,
};

/**
 * يضغط ملف صورة ويعيد Data URL مصغّر.
 * في حال تعذّر الضغط (متصفح قديم أو ملف غير صورة) يعيد الصورة الأصلية كما هي.
 */
export function compressImageFile(
  file: File,
  options: CompressOptions = {}
): Promise<string> {
  const { maxSize, quality } = { ...DEFAULTS, ...options };

  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined') {
      reject(new Error('compressImageFile must run in the browser'));
      return;
    }

    const reader = new FileReader();

    reader.onerror = () => reject(reader.error || new Error('فشل قراءة الصورة'));

    reader.onload = (event) => {
      const originalDataUrl = event.target?.result as string;
      if (!originalDataUrl) {
        reject(new Error('فشل قراءة الصورة'));
        return;
      }

      // الملفات غير القابلة للرسم (مثل SVG أحياناً) أو غير الصور: تُعاد كما هي
      if (!file.type.startsWith('image/')) {
        resolve(originalDataUrl);
        return;
      }

      const img = new Image();

      img.onload = () => {
        try {
          let { width, height } = img;

          // حساب النسبة للحفاظ على التناسب مع عدم تجاوز maxSize
          if (width > maxSize || height > maxSize) {
            if (width >= height) {
              height = Math.round((height * maxSize) / width);
              width = maxSize;
            } else {
              width = Math.round((width * maxSize) / height);
              height = maxSize;
            }
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;

          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(originalDataUrl);
            return;
          }

          // خلفية بيضاء لمنع ظهور شفافية PNG كخلفية سوداء عند التحويل لـ JPEG
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);

          const compressed = canvas.toDataURL('image/jpeg', quality);

          // إن كان الضغط لم يوفّر شيئاً (صورة صغيرة أصلاً) نُبقي الأصغر بينهما
          resolve(
            compressed && compressed.length < originalDataUrl.length
              ? compressed
              : originalDataUrl
          );
        } catch {
          resolve(originalDataUrl);
        }
      };

      img.onerror = () => resolve(originalDataUrl);
      img.src = originalDataUrl;
    };

    reader.readAsDataURL(file);
  });
}
