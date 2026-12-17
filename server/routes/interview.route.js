import express from "express"
import isAuth from "../middleware/isAuth.js"
import { analyseResume, finishInterview, generateQuestion, getInterviewReport, getMyInterviews, submitAnswer, startLiveInterview, submitTurn } from "../controllers/interview.Controller.js"

const interviewRouter=express.Router()

interviewRouter.post("/resume", ..., analyseResume)
interviewRouter.post("/generate-questions", isAuth, generateQuestion)
interviewRouter.post("/submit-answer", isAuth, submitAnswer)
interviewRouter.post("/start-live", isAuth, startLiveInterview)
interviewRouter.post("/turn", isAuth, submitTurn)
interviewRouter.post("/finish", isAuth, finishInterview)
interviewRouter.get("/get-interview", isAuth, getMyInterviews)
interviewRouter.get("/report/:id", isAuth, getInterviewReport)

export default interviewRouter
