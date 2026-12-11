import "server-only";
import { randomBytes } from "node:crypto";

/** Token do link público de rastreio: 144 bits aleatórios em base64url (impossível de adivinhar). */
export const newTrackingToken = () => randomBytes(18).toString("base64url");
