import { Capacitor } from '@capacitor/core'
import { GoogleAuth } from '@codetrix-studio/capacitor-google-auth'

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string

// drive.appdata: アプリ専用の隠し領域（記録データ）
// drive.file: アプリが作ったファイルだけ（マイドライブへの CSV 書き出し）
const SCOPES = 'https://www.googleapis.com/auth/drive.appdata https://www.googleapis.com/auth/drive.file'
const FILE_NAME = 'fitlog-data.json'

let tokenClient: google.accounts.oauth2.TokenClient | null = null
let accessToken: string | null = null

const isNative = Capacitor.isNativePlatform()

// ── Android (Native) ──────────────────────────────────────────
export async function initGoogleAuth(): Promise<void> {
  if (isNative) {
    await GoogleAuth.initialize({
      clientId: CLIENT_ID, // Web クライアントID（Android は google-services.json が処理）
      scopes: SCOPES.split(' '),
      grantOfflineAccess: true,
    })
  }
}

export async function requestAccessToken(): Promise<string> {
  if (isNative) {
    const user = await GoogleAuth.signIn()
    const token = user.authentication.accessToken
    accessToken = token
    return token
  }

  // ── Web ──────────────────────────────────────────────────────
  return new Promise((resolve, reject) => {
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPES,
      callback: (response: google.accounts.oauth2.TokenResponse) => {
        if ((response as { error?: string }).error) {
          reject(new Error((response as { error?: string }).error))
          return
        }
        accessToken = response.access_token
        resolve(accessToken)
      },
    })
    tokenClient.requestAccessToken({ prompt: '' })
  })
}

export function getAccessToken() {
  return accessToken
}

export function setAccessToken(token: string) {
  accessToken = token
}

// ── トークンの取り直し ─────────────────────────────────────
// Drive のトークンは1時間で切れる。Web はその場でログインし直し、
// Android は auth.ts が登録する関数（中継の refreshAccessToken）で取り直す
let nativeRefresher: (() => Promise<string | null>) | null = null
let renewing: Promise<boolean> | null = null

export function setNativeTokenRefresher(fn: () => Promise<string | null>) {
  nativeRefresher = fn
}

/** トークンを取り直す。同時に何本 401 が来ても取り直しは1回にまとめる */
export function renewAccessToken(): Promise<boolean> {
  renewing ??= (async () => {
    if (!isNative) {
      accessToken = null
      await requestAccessToken()
      return true
    }
    if (!nativeRefresher) return false
    return !!(await nativeRefresher())
  })().finally(() => { renewing = null })
  return renewing
}

/** Authorization を付けて送り、401（期限切れ）ならトークンを取り直して1回だけ送り直す */
async function authFetch(url: string, options: RequestInit = {}): Promise<Response> {
  if (!accessToken) throw new Error('Not authenticated')
  const send = () => fetch(url, {
    ...options,
    headers: { ...(options.headers || {}), Authorization: `Bearer ${accessToken}` },
  })
  const res = await send()
  if (res.status !== 401) return res
  const renewed = await renewAccessToken().catch(() => false)
  return renewed ? send() : res
}

// ── Drive API ─────────────────────────────────────────────────
async function driveRequest(path: string, options: RequestInit = {}): Promise<Response> {
  const res = await authFetch(`https://www.googleapis.com/drive/v3${path}`, options)
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`Drive API error: ${res.status} - ${body}`)
  }
  return res
}

async function findDataFile(): Promise<string | null> {
  const res = await driveRequest(
    `/files?spaces=appDataFolder&q=name='${FILE_NAME}'&fields=files(id)`
  )
  const data = await res.json()
  return data.files?.[0]?.id ?? null
}

// ── 汎用ファイル操作 ─────────────────────────────────────────
async function findFile(name: string): Promise<string | null> {
  const res = await driveRequest(
    `/files?spaces=appDataFolder&q=name='${name}'&fields=files(id)`
  )
  const data = await res.json()
  return data.files?.[0]?.id ?? null
}

export async function loadFileFromDrive<T>(name: string): Promise<T | null> {
  const fileId = await findFile(name)
  if (!fileId) return null
  const res = await driveRequest(`/files/${fileId}?alt=media`)
  return res.json()
}

export async function saveFileToDrive<T>(name: string, data: T): Promise<void> {
  const body = JSON.stringify(data)
  const fileId = await findFile(name)
  if (fileId) {
    const res = await authFetch(
      `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=media`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body,
      }
    )
    if (!res.ok) {
      const text = await res.text().catch(() => '')
      throw new Error(`Drive update error: ${res.status} - ${text}`)
    }
  } else {
    const meta = JSON.stringify({ name, parents: ['appDataFolder'] })
    const form = new FormData()
    form.append('metadata', new Blob([meta], { type: 'application/json' }))
    form.append('file', new Blob([body], { type: 'application/json' }))
    const res = await authFetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
      { method: 'POST', body: form }
    )
    if (!res.ok) throw new Error(`Drive upload error: ${res.status}`)
  }
}

// ── 画像などバイナリファイル ─────────────────────────────────
// base64文字列を appDataFolder に新規アップロードし、ファイルIDを返す
export async function uploadImageToDrive(base64: string, mimeType: string): Promise<string> {
  // base64 → Blob
  const bin = atob(base64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  const blob = new Blob([bytes], { type: mimeType })

  const ext = mimeType.split('/')[1] || 'jpg'
  const meta = JSON.stringify({ name: `recipe-img-${crypto.randomUUID()}.${ext}`, parents: ['appDataFolder'] })
  const form = new FormData()
  form.append('metadata', new Blob([meta], { type: 'application/json' }))
  form.append('file', blob)
  const res = await authFetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
    { method: 'POST', body: form }
  )
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Drive image upload error: ${res.status} - ${text}`)
  }
  const data = await res.json()
  return data.id as string
}

// ファイルID のバイナリを取得して表示用の Blob URL を返す
export async function loadImageUrlFromDrive(fileId: string): Promise<string> {
  const res = await driveRequest(`/files/${fileId}?alt=media`)
  const blob = await res.blob()
  return URL.createObjectURL(blob)
}

// ファイルを削除する（レシピ削除・画像差し替え時）
export async function deleteFileFromDrive(fileId: string): Promise<void> {
  await driveRequest(`/files/${fileId}`, { method: 'DELETE' })
}

// ── fitlog-data.json（既存） ──────────────────────────────────
export async function loadFromDrive<T>(): Promise<T | null> {
  const fileId = await findDataFile()
  if (!fileId) return null
  const res = await driveRequest(`/files/${fileId}?alt=media`)
  return res.json()
}

export async function saveToDrive<T>(data: T): Promise<void> {
  const body = JSON.stringify(data)
  const fileId = await findDataFile()

  if (fileId) {
    // アップロード系は別ベース URL なので driveRequest を使わない
    const res = await authFetch(
      `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=media`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body,
      }
    )
    if (!res.ok) {
      const text = await res.text().catch(() => '')
      throw new Error(`Drive update error: ${res.status} - ${text}`)
    }
  } else {
    const meta = JSON.stringify({ name: FILE_NAME, parents: ['appDataFolder'] })
    const form = new FormData()
    form.append('metadata', new Blob([meta], { type: 'application/json' }))
    form.append('file', new Blob([body], { type: 'application/json' }))
    const res = await authFetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
      {
        method: 'POST',
        body: form,
      }
    )
    if (!res.ok) throw new Error(`Drive upload error: ${res.status}`)
  }
}

// ── マイドライブへの CSV 書き出し（drive.file スコープ） ─────────
const FOLDER_MIME = 'application/vnd.google-apps.folder'

function escapeQuery(v: string) {
  return v.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
}

/** マイドライブ直下のフォルダを探し、なければ作って ID を返す */
export async function ensureMyDriveFolder(name: string): Promise<string> {
  const q = encodeURIComponent(
    `name='${escapeQuery(name)}' and mimeType='${FOLDER_MIME}' and 'root' in parents and trashed=false`
  )
  const res = await driveRequest(`/files?spaces=drive&q=${q}&fields=files(id)`)
  const found = (await res.json()).files?.[0]?.id as string | undefined
  if (found) return found

  const created = await driveRequest('/files?fields=id', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: FOLDER_MIME, parents: ['root'] }),
  })
  return (await created.json()).id as string
}

/** フォルダ内で、名前が prefix で始まるファイル名の一覧 */
export async function listFileNamesInFolder(folderId: string, prefix: string): Promise<string[]> {
  const q = encodeURIComponent(
    `'${escapeQuery(folderId)}' in parents and name contains '${escapeQuery(prefix)}' and trashed=false`
  )
  const res = await driveRequest(`/files?spaces=drive&q=${q}&fields=files(name)&pageSize=100`)
  const files = ((await res.json()).files ?? []) as { name: string }[]
  // name contains は前方一致ではないため、ここで絞り込む
  return files.map((f) => f.name).filter((n) => n.startsWith(prefix))
}

/** フォルダに CSV ファイルを新規作成する */
export async function uploadCsvToFolder(folderId: string, name: string, content: string): Promise<void> {
  const meta = JSON.stringify({ name, mimeType: 'text/csv', parents: [folderId] })
  const form = new FormData()
  form.append('metadata', new Blob([meta], { type: 'application/json' }))
  form.append('file', new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const res = await authFetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
    { method: 'POST', body: form }
  )
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Drive CSV upload error: ${res.status} - ${text}`)
  }
}
