import { Client, Account, Databases, Storage } from 'appwrite'

const endpoint = import.meta.env.VITE_APPWRITE_ENDPOINT?.trim()
const projectId = import.meta.env.VITE_APPWRITE_PROJECT_ID?.trim()

export const appwriteConfigured = Boolean(endpoint && projectId)

export const appwriteClient = appwriteConfigured
  ? new Client()
      .setEndpoint(endpoint)
      .setProject(projectId)
  : null

export const appwriteAccount = appwriteClient ? new Account(appwriteClient) : null
export const appwriteDatabases = appwriteClient ? new Databases(appwriteClient) : null
export const appwriteStorage = appwriteClient ? new Storage(appwriteClient) : null
