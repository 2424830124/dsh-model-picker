/** One sanitization policy shared by the browser reporter and Host route. */
const SENSITIVE_QUERY = /([?&](?:token|api[_-]?key|secret|password|authorization|credential)=)[^&\s#]*/gi
const SENSITIVE_FIELD = /((?:api[_-]?key|token|secret|password|authorization|credential)(?:["'\s:=]+))[^,\s}\"&]+/gi
const BEARER = /(bearer\s+)[^\s,;]+/gi
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/g

export function sanitizeDiagnostic(value, limit = 200) {
  let text = typeof value === 'string' ? value : String(value ?? '')
  text = text.replace(CONTROL, ' ')
    .replace(BEARER, '$1[redacted]')
    .replace(SENSITIVE_QUERY, '$1[redacted]')
    .replace(SENSITIVE_FIELD, '$1[redacted]')
    .replace(/\[redacted\](?:\s+\[redacted\])+/g, '[redacted]')
  return text.slice(0, limit)
}
