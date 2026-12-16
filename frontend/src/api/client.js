import axios from 'axios'

export const API_BASE_URL = '/api'

export const AUTH_PATHS = {
  token: '/auth/token/',
  refresh: '/auth/token/refresh/',
}

export function getStorage() {
  return window.localStorage
}

export function clearTokens(storage = getStorage()) {
  storage.removeItem('accessToken')
  storage.removeItem('refreshToken')
}

export function createApiClient(options = {}) {
  const { baseURL = API_BASE_URL } = options
  const instance = axios.create({ baseURL })

  const client = {
    instance,
    async login(username, password) {
      const response = await instance.post(AUTH_PATHS.token, { username, password })
      return response.data
    },
    async health() {
      const response = await instance.get('/health/')
      return response.data
    },
    async listFiles() {
      const response = await instance.get('/files/')
      return response.data
    },
    async createJob(payload) {
      const response = await instance.post('/jobs/', payload)
      return response.data
    },
  }

  return client
}

export const api = createApiClient()

export default api
