import express, { NextFunction } from "express";
import {Request, Response} from "express";
import {config, migrationConfig}  from "./config.js";
import { createUser, deleteAllUsers, deleteChirpById, getChirp, getRefreshToken, getUserByEmail, revokeRefreshToken, saveRefreshToken, updatedCred, upgradeChirpyRed } from "./db/queries/users.js";
import { createChirp, retrieveChirps, retrieveOneChirp, retrieveChirpsWithAuthor, sortAscending, sortDescending } from "./db/queries/chirps.js";
import { hashPassword, checkPasswordHash, makeJWT, validateJWT, getBearerToken, makeRefreshToken, getAPIKey } from "./auth.js";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { migrate } from "drizzle-orm/postgres-js/migrator";
//import { timestamp } from "drizzle-orm/gel-core";

const migrationClient = postgres(config.db.dbURL, {max:1});
await migrate(drizzle(migrationClient), migrationConfig);
migrationClient.end();

const app = express();
const PORT = 8080;

// # Creating handlers

//--- 1 - Adding the readiness endpoint ----

// Defining the readiness handler
const handlerReadiness = (req: Request, res: Response) => {
  res.set("Content-Type", "text/plain; charset=utf-8");
  res.send("OK");
};


// Defining the handler that writes the number of requests that have been counted
const handlerMetrics  = (req: Request, res: Response) => {
  res.set("Content-Type", "text/html; charset=utf-8");
  res.send(
    `
    <html>
  <body>
    <h1>Welcome, Chirpy Admin</h1>
    <p>Chirpy has been visited ${config.api.fileserverHits} times!</p>
  </body>
</html>
    `
  );
}

// Defining the handler that resets the fileserverHits counter to 0
const handlerResetMetrics = (req: Request, res: Response) => {
  config.api.fileserverHits = 0;
  res.set("Content-Type", "text/plain; charset=utf-8");
  res.send(`Hits counter reset to: ${config.api.fileserverHits}`);
}

// Error-handlina useg middleware: we defined how the server should throw errors based on the code.

export const errorHandler = (err: Error, req: Request, res: Response, next: NextFunction) => {
  if (err instanceof NotFoundError){
    res.status(404).json({error: err.message})
  }
  else if(err instanceof BadRequestError){
    res.status(400).json({error: err.message})
  }
  else if(err instanceof UnauthorizedError){
    res.status(401).json({error: err.message})
  }
  else if(err instanceof ForbiddenError){
    res.status(403).json({error: err.message})
  }else{
    console.log(err);
    res.status(500).json({error : "Something went wring on our end"});
  }
};

// Handler for creating a new user :

async function userCreateHandler (req: Request, res:Response) {
  const {email, password} = req.body;

  if(!email){
    res.status(400).json({error: "Email is required"});
    return;
  }

  if(!password){
    res.status(400).json({error: "Password is required"});
  }

  const hashedPassword = await hashPassword(password);
  const user = await createUser({email, hashedPassword})

  res.status(201).json({
    id: user.id,
    email: user.email,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    isChirpyRed: user.isChirpyRed,
  });

}

// Creating a handler to reset all the users of the db :

async function handlerReset(req: Request, res: Response){
  if (config.api.platform !== "dev"){
    res.status(403).json({error: "Forbidden"});
    return;
  }

  config.api.fileserverHits = 0;

  await deleteAllUsers();

  res.status(200).send("Reset complete");
}


// 4. Handler which accepts payload as JSON and provide a message :
// Create a list of words to be filtered out
const list = ["kerfuffle", "sharbert", "fornax"];
async function createChirpHandler(req: Request, res: Response) {
  // 1. Who is this? Get the token from the header and check it
  const token = getBearerToken(req);

  let userId: string;
  try {
    userId = validateJWT(token, config.jwt.secret);
  } catch (err) {
    throw new UnauthorizedError("Invalid or expired token");
  }

  // 2. Check the chirp itself (only "body" comes from the request now)
  type ChirpRequest = {
    body: string;
  };
  let { body }: ChirpRequest = req.body;

  if (!body) {
    throw new BadRequestError("Missing body");
  }

  if (body.length > 140) {
    throw new BadRequestError("Chirp is too long. Max length is 140");
  }

  // 3. Replace bad words
  let words = body.split(" ");
  for (const badWord of list) {
    words = words.map((w) => (w.toLowerCase() === badWord ? "****" : w));
  }
  body = words.join(" ");

  // 4. Save it with the user ID from the token
  const chirp = await createChirp(body, userId);
  res.status(201).json(chirp);
}

async function allChirps(req:Request, res: Response){

  /*type ChirpRequest = {
    body: string;
    userId: string;
  };*/
  // An optional query parameter to specify the ID of the author:
  //const authorId = req.query.authorId;
  const sort = req.query.sort;

  /*if(!authorId){
    const chirp = await retrieveChirps();
    res.status(200).json(chirp);
  }

  if (typeof authorId == "string" && authorId){
   const chirp =  await retrieveChirpsWithAuthor(authorId);
   res.status(200).json(chirp);
  }*/

  // An optional query parameter to sort:

  if (typeof sort === "string" && sort === "asc"){
    const chirp = await sortAscending();
    res.status(200).json(chirp)
  }else if (typeof sort === "string" && sort === "desc"){
    const chirp = await sortDescending();
    res.status(200).json(chirp)
  }else if (!sort){
    const chirp = await sortAscending();
    res.status(200).json(chirp)
  }
}


//Handler to return just one chirp :
async function oneChirp(req: Request<{chirpId: string}>, res: Response){
  const {chirpId} = req.params;
  const chirp = await retrieveOneChirp(chirpId);
  if (!chirp){
    throw new NotFoundError("Chirp not found");
  }
  res.status(200).json(chirp);
}

async function loginHandler(req: Request, res: Response){
  const {password, email } = req.body;
  const user = await getUserByEmail(email);
  if (!user){
    res.status(401).json({error: "incorrect email or password"});
    return;
  }

  const ONE_HOUR = 60 * 60; // 3600 seconds

  const matches = await checkPasswordHash(password, user.hashedPassword);
  if (!matches) {
    res.status(401).json({ error: "incorrect email or password" });
    return;
  }

  const accessToken = makeJWT(user.id, ONE_HOUR, config.jwt.secret);

  const refreshToken = makeRefreshToken();
  await saveRefreshToken(user.id, refreshToken);

  res.status(200).json(
    {
      id: user.id,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      email: user.email,
      token: accessToken,
      refreshToken: refreshToken,
      isChirpyRed: user.isChirpyRed,
    }
  )
}

async function refreshTokenHandler(req: Request, res:Response){
  const refreshToken = getBearerToken(req);

  const stored = await getRefreshToken(refreshToken);

  if (!stored || stored.revokedAt || stored.expiresAt < new Date()){
    throw new UnauthorizedError("Invalid refresh token");
  }

  const ONE_HOUR = 60*60;

  const accessToken = makeJWT(stored.userId, ONE_HOUR, config.jwt.secret);

  res.status(200).json({token: accessToken})
}

async function revokeTokenHandler(req: Request, res: Response){
  const refreshToken = getBearerToken(req);


  const revoked = await revokeRefreshToken(refreshToken);
  //const stored = await getRefreshToken(refreshToken);

  if (!revoked){
    throw new UnauthorizedError("Invalid refresh token");
  }

  res.status(204).send();
}

async function updateCredentials(req: Request, res: Response){
  let userId: string;

  try{
    const token = getBearerToken(req);
    userId = validateJWT(token, config.jwt.secret);
  }catch (err){
    throw new UnauthorizedError("Invalid or missing token")
  }

  const {password, email} = req.body;

  if (!email || !password){
    throw new BadRequestError("Missing email or password")
  }


  let hashedPassword = await hashPassword(password);

  let user = await updatedCred(userId, email, hashedPassword);

  if (!user){
    throw new NotFoundError("User not found");
  }

  res.status(200).json({
    id: user.id,
    email:user.email,
    updatedAt: user.updatedAt,
    createdAt: user.createdAt,
    isChirpyRed: user.isChirpyRed,
  });
}

async function deleteChirp(req: Request, res: Response){
  let userId: string;
  try{
    const token = getBearerToken(req);
    userId = validateJWT(token, config.jwt.secret);
  }catch (err){
    throw new UnauthorizedError("Invalid or missing token")
  }

  const chirpId = req.params.chirpId;
  if (typeof chirpId !== "string") {
  throw new BadRequestError("Invalid chirp ID");
}

  const chirp = await getChirp(chirpId);
  if (!chirp){
    throw new NotFoundError("Chirp not found");
  }

  if (chirp.userId !== userId){
    throw new ForbiddenError("Access denied");
  }

  await deleteChirpById(chirpId);
  res.status(204).send();
}

async function upgradeUser(req: Request, res:Response){
  const {event, data} = req.body;

  if(getAPIKey(req) !== config.api.polka){
    throw new UnauthorizedError("Non-valid API key");
  }

  if (event !== "user.upgraded"){
    res.status(204).send();
    return;
  }

  if (!data || typeof data.userId !== "string") {
    throw new BadRequestError("Missing userId");
  }

  const user = await upgradeChirpyRed(data.userId);

  if (!user){
    throw new NotFoundError("User not found");
  }

  res.status(204).send()
}

// # Callling handlers, middlewares and defining endpoints

// Calling the readiness handler when the /healthz endpoint is accessed
app.get("/api/healthz", handlerReadiness);

// Calling the metrics handler when the /metrics endpoint is accessedForbiddenError
app.get("/admin/metrics", handlerMetrics);

// Calling the reset-metrics handler when the /reset endpoint is accessed
//app.post("/admin/reset", handlerResetMetrics);

// Middleware to log non-OK responses
app.use(middlewareLogResponses);

// Middleware to parse JSON bodies automatically, so we don't have to manually collect chunks of data
app.use(express.json());

// Middleware to increment the fileserverHits counter
app.use(middlewareMetricsInc);

app.use("/app", express.static("./src/app"));

//app.post("/api/validate_chirp", handlerValidateChirp);

app.post("/api/users", userCreateHandler);

app.post("/admin/reset", handlerReset);

app.post("/api/chirps", createChirpHandler);

app.post("/api/login", loginHandler);

app.post("/api/refresh", refreshTokenHandler);

app.post("/api/revoke", revokeTokenHandler);

app.post("/api/polka/webhooks", upgradeUser)

app.get("/api/chirps", allChirps);

app.get("/api/chirps/:chirpId", oneChirp);

app.put("/api/users", updateCredentials);

app.delete("/api/chirps/:chirpId", deleteChirp);

app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`Server is running at http://localhost:${PORT}`);
});

// # Creating middlewares

// --- 2 - Creating the middleware which  logs non-OK responses----
function middlewareLogResponses(req: Request, res: Response, next: () => void) {
  // Store the original send function
  const originalSend = res.send;

  res.on("finish", () => {
    if (res.statusCode !== 200) {
      console.log(`[NON-OK] ${req.method} ${req.originalUrl} - Status: ${res.statusCode}`);
    }
  });

  // Call the next middleware in the stack
  next();
}

function middlewareMetricsInc(req: Request, res: Response, next: NextFunction){
  config.api.fileserverHits++;
  next();
}

// # Creating errors classes

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
  }
}

export class BadRequestError extends Error{
  constructor(message: string){
    super(message);
  }
}

export class UnauthorizedError extends Error{
  constructor(message: string){
    super(message);
  }
}

export class ForbiddenError extends Error{
  constructor(message: string){
    super(message);
  }
}
