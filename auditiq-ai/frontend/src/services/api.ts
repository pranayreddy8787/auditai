import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1';

function getCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp(`(^| )${name}=([^;]+)`));
  return match ? decodeURIComponent(match[2]) : null;
}

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20000,
  withCredentials: true,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('auditiq_access_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  const csrf = localStorage.getItem('auditiq_csrf_token') || getCookie('auditiq_csrf_token');
  if (csrf) {
    config.headers['X-CSRF-Token'] = csrf;
  }
  return config;
});

let isRefreshing = false;

api.interceptors.response.use(
  (resp) => resp,
  async (error) => {
    const originalRequest = error.config;
    if (error.response?.status === 401 && !originalRequest?._retry && !isRefreshing) {
      const refreshToken = localStorage.getItem('auditiq_refresh_token');
      if (refreshToken || getCookie('auditiq_csrf_token')) {
        originalRequest._retry = true;
        isRefreshing = true;
        try {
          const csrf = localStorage.getItem('auditiq_csrf_token') || getCookie('auditiq_csrf_token');
          const r = await axios.post(
            `${API_BASE_URL}/auth/refresh`,
            refreshToken ? { refreshToken } : {},
            {
              withCredentials: true,
              headers: csrf ? { 'X-CSRF-Token': csrf } : undefined,
            }
          );
          localStorage.setItem('auditiq_access_token', r.data.accessToken);
          if (r.data.refreshToken) {
            localStorage.setItem('auditiq_refresh_token', r.data.refreshToken);
          }
          if (r.data.csrfToken) {
            localStorage.setItem('auditiq_csrf_token', r.data.csrfToken);
          }
          originalRequest.headers.Authorization = `Bearer ${r.data.accessToken}`;
          isRefreshing = false;
          return api(originalRequest);
        } catch {
          isRefreshing = false;
          localStorage.removeItem('auditiq_access_token');
          localStorage.removeItem('auditiq_refresh_token');
          localStorage.removeItem('auditiq_csrf_token');
          localStorage.removeItem('auditiq_user');
          window.location.href = '/login';
        }
      }
    }
    return Promise.reject(error);
  }
);
