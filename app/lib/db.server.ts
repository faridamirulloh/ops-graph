import neo4j, { type Driver, type Session } from "neo4j-driver";
import { errorDetails, log } from "./log.server";

let driver: Driver | undefined;

function databaseConfig() {
  const uri = process.env.COGNODB_URI;
  const username = process.env.COGNODB_USERNAME;
  const password = process.env.COGNODB_PASSWORD;

  if (!uri || !username || !password) {
    throw new Error("CognoDB environment variables are not configured");
  }

  return { uri, username, password };
}

export function getDriver() {
  if (!driver) {
    const { uri, username, password } = databaseConfig();
    driver = neo4j.driver(uri, neo4j.auth.basic(username, password), {
      connectionAcquisitionTimeout: 5_000,
      maxConnectionPoolSize: 20,
    });
  }
  return driver;
}

export function openReadSession(): Session {
  return getDriver().session({ defaultAccessMode: neo4j.session.READ });
}

export function openWriteSession(): Session {
  return getDriver().session({ defaultAccessMode: neo4j.session.WRITE });
}

export async function verifyDatabase() {
  try {
    await getDriver().verifyConnectivity();
    log("info", "cognodb_connected");
  } catch (error) {
    log("error", "cognodb_connectivity_failed", errorDetails(error));
  }
}

export async function closeDatabase() {
  if (!driver) return;
  await driver.close();
  driver = undefined;
}
