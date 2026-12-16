import axios from 'axios'

export const API_BASE_URL = '/api'

export const AUTH_PATHS = {
  token: '/auth/token/',
  refresh: '/auth/token/refresh/',
  verify: '/auth/token/verify/',
}

export function getStorage() {
  return window.localStorage
}

export function getAccessToken(storage = getStorage()) {
  return storage.getItem('accessToken')
}

export function getStoredUser(storage = getStorage()) {
  const value = storage.getItem('user')
  if (!value) return null
  try {
    return JSON.parse(value)
  } catch {
    storage.removeItem('user')
    return null
  }
}

export function userFromToken(token) {
  if (!token) return null
  try {
    const payload = JSON.parse(window.atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    return {
      id: payload.user_id ?? payload.id ?? null,
      username: payload.username ?? null,
      role: payload.role ?? null,
    }
  } catch {
    return null
  }
}

export function clearTokens(storage = getStorage()) {
  storage.removeItem('accessToken')
  storage.removeItem('refreshToken')
  storage.removeItem('user')
}

export function normalizeApiError(error) {
  const data = error?.response?.data
  const fieldErrors = data && typeof data === 'object' && !Array.isArray(data)
    ? Object.fromEntries(Object.entries(data).filter(([key]) => key !== 'detail'))
    : {}
  const detail = data?.detail
  const message =
    (typeof detail === 'string' && detail) ||
    (typeof data?.error === 'string' && data.error) ||
    error?.message ||
    'Wystąpił nieoczekiwany błąd.'

  return {
    status: error?.response?.status ?? null,
    message,
    fieldErrors,
  }
}

export function flattenFieldErrors(errors) {
  return Object.values(errors ?? {}).flatMap((value) =>
    Array.isArray(value) ? value.map(String) : value && typeof value === 'object'
      ? flattenFieldErrors(value)
      : value == null ? [] : [String(value)],
  )
}

export function createApiClient(options = {}) {
  const { baseURL = API_BASE_URL, storage = getStorage() } = options
  const instance = axios.create({ baseURL })
  const unauthorizedHandlers = new Set()
  let refreshRequest = null

  instance.interceptors.request.use((config) => {
    const token = getAccessToken(storage)
    if (token) config.headers.Authorization = `Bearer ${token}`
    return config
  })

  instance.interceptors.response.use(
    (response) => response,
    async (error) => {
      const request = error.config
      if (error.response?.status !== 401 || !request || request._retry) {
        return Promise.reject(error)
      }
      if (request.url?.endsWith(AUTH_PATHS.token)) {
        return Promise.reject(error)
      }

      const refreshToken = storage.getItem('refreshToken')
      if (!refreshToken) {
        clearTokens(storage)
        unauthorizedHandlers.forEach((handler) => handler())
        return Promise.reject(error)
      }

      request._retry = true
      try {
        if (!refreshRequest) {
          refreshRequest = axios
            .post(`${baseURL}${AUTH_PATHS.refresh}`, { refresh: refreshToken })
            .then(({ data }) => {
              storage.setItem('accessToken', data.access)
              if (data.refresh) storage.setItem('refreshToken', data.refresh)
              return data.access
            })
            .finally(() => {
              refreshRequest = null
            })
        }
        const accessToken = await refreshRequest
        request.headers.Authorization = `Bearer ${accessToken}`
        return instance(request)
      } catch (refreshError) {
        clearTokens(storage)
        unauthorizedHandlers.forEach((handler) => handler())
        return Promise.reject(refreshError)
      }
    },
  )

  const client = {
    instance,
    registerUnauthorizedHandler(handler) {
      unauthorizedHandlers.add(handler)
      return () => unauthorizedHandlers.delete(handler)
    },
    async login(username, password) {
      const { data } = await instance.post(AUTH_PATHS.token, { username, password })
      storage.setItem('accessToken', data.access)
      storage.setItem('refreshToken', data.refresh)
      storage.setItem('user', JSON.stringify({
        ...userFromToken(data.access),
        username,
        role: data.role ?? userFromToken(data.access)?.role ?? null,
      }))
      return data
    },
    logout() {
      clearTokens(storage)
    },
    async verify() {
      const { data } = await instance.post(AUTH_PATHS.verify, { token: getAccessToken(storage) })
      return data
    },
    async health() {
      const { data } = await instance.get('/health/')
      return data
    },
    async listFiles(params = {}) {
      const { data } = await instance.get('/files/', { params })
      return data
    },
    async uploadFile(file, config = {}) {
      const formData = new FormData()
      formData.append('file', file)
      const { data } = await instance.post('/files/', formData, config)
      return data
    },
    async getFile(id) {
      const { data } = await instance.get(`/files/${id}/`)
      return data
    },
    async deleteFile(id) {
      const { data } = await instance.delete(`/files/${id}/`)
      return data
    },
    async listJobs(params = {}) {
      const { data } = await instance.get('/jobs/', { params })
      return data
    },
    async getJob(id) {
      const { data } = await instance.get(`/jobs/${id}/`)
      return data
    },
    async createJob(payload) {
      const { data } = await instance.post('/jobs/', payload)
      return data
    },
    async cancelJob(id) {
      const { data } = await instance.post(`/jobs/${id}/cancel/`)
      return data
    },
    async retryJob(id) {
      const { data } = await instance.post(`/jobs/${id}/retry/`)
      return data
    },
    async downloadOutput(jobId, outputId, config = {}) {
      const { data } = await instance.get(`/jobs/${jobId}/download/`, {
        ...config,
        params: { output_id: outputId },
        responseType: 'blob',
      })
      return data
    },
    async listHistory(params = {}) {
      const { data } = await instance.get('/history/', { params })
      return data
    },
  }

  return client
}

export const api = createApiClient()

export default api
