import express from "express"
import isAuth from "../middleware/isAuth.js"   
import { synthesize } from "../controllers/tts.controller.js"

const ttsRouter=express.Router()
ttsRouter.post("/",isAuth,synthesize)

export default ttsRouter
