import axios from 'axios'

const api = axios.create({
  baseURL: '/api',
  timeout: 30000,
})

export default api

// Convenience helpers
export const getDashboard = () => api.get('/dashboard')
export const getIncidents = (params) => api.get('/incidents', { params })
export const createIncident = (data) => api.post('/incidents', data)
export const updateIncident = (id, data) => api.patch(`/incidents/${id}`, data)
export const deleteIncident = (id) => api.delete(`/incidents/${id}`)

export const getViolations = (params) => api.get('/violations', { params })
export const updateViolation = (id, data) => api.patch(`/violations/${id}`, data)

export const getAlerts = (params) => api.get('/alerts', { params })
export const updateAlert = (id, data) => api.patch(`/alerts/${id}`, data)
export const deleteAlert = (id) => api.delete(`/alerts/${id}`)

export const getAnalytics = (period) => api.get('/analytics', { params: { period } })

export const getMapZones = () => api.get('/map/zones')
export const getMapMarkers = () => api.get('/map/markers')

export const getReports = () => api.get('/reports')

export const uploadVideo = (formData, onProgress) =>
  api.post('/videos/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: onProgress,
    timeout: 120000,
  })

export const startAnalysis = (sessionId) => api.post(`/videos/analyze/${sessionId}`)
export const stopAnalysis = (sessionId) => api.post(`/videos/stop/${sessionId}`)
export const resetAnalysis = (sessionId) => api.post(`/videos/reset/${sessionId}`)
export const getVideoStatus = (sessionId) => api.get(`/videos/status/${sessionId}`)

export const getProcessingSettings = () => api.get('/settings/processing')
export const updateProcessingSettings = (data) => api.post('/settings/processing', data)

// ── New surveillance architecture ─────────────────────────────────────────────
export const uploadSurveillanceVideo = (formData, onProgress) =>
  api.post('/surveillance/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: onProgress,
    timeout: 120000,
  })

export const startSurveillanceSession  = (id)  => api.post(`/surveillance/${id}/start`)
export const pauseSurveillanceSession  = (id)  => api.post(`/surveillance/${id}/pause`)
export const resumeSurveillanceSession = (id)  => api.post(`/surveillance/${id}/resume`)
export const stopSurveillanceSession   = (id)  => api.post(`/surveillance/${id}/stop`)
export const stopActiveSession         = ()    => api.post('/surveillance/stop-active')
export const getActiveSurveillance     = ()    => api.get('/surveillance/active')
export const getSurveillanceSession    = (id)  => api.get(`/surveillance/${id}`)
export const getSurveillanceVehicles   = (id)  => api.get(`/surveillance/${id}/vehicles`)
export const getSurveillanceAnalytics  = (id)  => api.get(`/surveillance/${id}/analytics`)
export const calibrateSurveillance     = (id, ppm) => api.post(`/surveillance/${id}/calibrate`, { pixels_per_metre: ppm })

export const startSurveillanceStream = (source, label, location) =>
  api.post('/surveillance/stream-source', { source, label, location: location || {} })
