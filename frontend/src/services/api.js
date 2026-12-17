import axios from 'axios';

export const API_BASE_URL = (process.env.REACT_APP_API_URL || 'http://localhost:5000').replace(/\/+$/, '');
const FRONTEND_URL = (process.env.REACT_APP_FRONTEND_URL || window.location.origin).replace(/\/+$/, '');

export const uploadConvertedFile = async (blob, fileName) => {
  const formData = new FormData();
  formData.append('convertedFile', blob, fileName);

  // Pas d'en-tête Content-Type manuel : le navigateur doit ajouter le boundary.
  const response = await axios.post(`${API_BASE_URL}/upload`, formData);
  return response.data;
};

export const downloadSharedFile = (fileId) =>
  axios.get(`${API_BASE_URL}/download/${encodeURIComponent(fileId)}`, {
    responseType: 'blob',
  });

// Retourne l'URL de la page de partage frontend (pas l'endpoint backend direct)
export const getDownloadUrl = (fileId) => `${FRONTEND_URL}/share/${fileId}`;

export const getUploadErrorMessage = (err) => {
  const status = err?.response?.status;
  if (!err?.response) return 'Serveur de partage injoignable';
  if (status === 413) return 'Fichier trop volumineux (50 Mo max)';
  if (status === 415) return 'Type de fichier refusé par le serveur';
  if (status === 403) return 'Origine non autorisée par le serveur';
  return `Erreur serveur (${status})`;
};
