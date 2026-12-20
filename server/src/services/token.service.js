import jwt from "jsonwebtoken";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const localPrivateKeyPath = path.resolve(__dirname, "../../keys/private.pem");
const publicKeyPath = path.resolve(__dirname, "../../keys/public.pem");
const productionPrivateKeyPath = "/etc/secrets/private.pem";

export const resolvePrivateKeyPath = ({ nodeEnv = process.env.NODE_ENV, render = process.env.RENDER } = {}) => (
    nodeEnv === "production" || String(render).toLowerCase() === "true"
        ? productionPrivateKeyPath
        : localPrivateKeyPath
);

const privateKeyPath = resolvePrivateKeyPath();

const privateKey = fs.readFileSync(privateKeyPath, "utf8");
const publicKey = fs.readFileSync(publicKeyPath, "utf8");

 const generateAccessToken = (user, sessionId) => {
    if (!user?._id || !sessionId) throw new Error("A valid user and session ID are required.");
    return jwt.sign(
        {
            sub: user._id.toString(),
            role: user.role,
            tokenVersion: user.tokenVersion ?? 0,
            sessionId
        },
        privateKey,
        {
            algorithm: "RS256",
            expiresIn: "15m",
            issuer: "getheva-api",
            audience: "getheva-client"
        }
    );
};

 const verifyAccessToken = (token) => {
    return jwt.verify(token, publicKey, {
        algorithms: ["RS256"],
        issuer: "getheva-api",
        audience: "getheva-client"
    });
};

export { verifyAccessToken, generateAccessToken };
