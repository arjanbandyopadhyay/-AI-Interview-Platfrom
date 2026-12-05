// server/routes/rating.route.js
import express from "express"
import isAuth from "../middleware/isAuth.js"   
import { submitRating, getRatingSummary } from "../controllers/rating.controller.js"

const ratingRouter=express.Router()
ratingRouter.get("/summary",getRatingSummary)   
ratingRouter.post("/",isAuth,submitRating)     

export default ratingRouter
