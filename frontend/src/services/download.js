// Déclenche le téléchargement d'un Blob.
// On passe par une data URL (base64) : contrairement à une blob URL, elle reste
// valide même si le clic n'est pas déclenché directement par un geste utilisateur
// (ex. « Tout télécharger » enchaîné).
export const triggerDownload = (blob, fileName) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const a = document.createElement('a');
      a.style.display = 'none';
      a.href = reader.result;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      resolve();
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

export const formatSize = (bytes) =>
  bytes > 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

// Extrait le nom de fichier d'un en-tête Content-Disposition.
// Priorité à filename*=UTF-8''… (RFC 5987), sinon filename="…".
export const parseContentDisposition = (header) => {
  if (!header) return null;

  const extended = header.match(/filename\*\s*=\s*([^']*)'[^']*'([^;]+)/i);
  if (extended) {
    try {
      return decodeURIComponent(extended[2].trim());
    } catch {
      /* encodage invalide : on tente le paramètre simple */
    }
  }

  const simple = header.match(/filename\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^;]+))/i);
  if (simple) {
    return (simple[1] ?? simple[2]).replace(/\\(.)/g, '$1').trim();
  }
  return null;
};
