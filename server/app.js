import express from "express"
import cookieParser from "cookie-parser"
import cors from "cors"
import authRouter from "./routes/auth.route.js"
import userRouter from "./routes/user.route.js"
import interviewRouter from "./routes/interview.route.js"
import paymentRouter from "./routes/payment.route.js"
import { globalLimiter, authLimiter } from "./middleware/limiters.js"
import { requestTiming } from "./middleware/requestTiming.js"
import ttsRouter from "./routes/tts.route.js"
import ratingRouter from "./routes/rating.route.js"

const app=express()

app.set("trust proxy",Number(process.env.TRUST_PROXY ?? 1))

app.use(requestTiming())   // Server-Timing header + log of slow requests


app.get("/health",(req,res)=>{
    res.set("Cache-Control","no-store")
    res.json({ok:true,uptime:Math.round(process.uptime())})
})

app.use(cors({
    origin:process.env.CLIENT_URL || "https://ai-interview-platfrom-client.onrender.com",
    credentials:true
}))

app.use(globalLimiter)   
app.use(express.json({limit:"100kb"}))
app.use(cookieParser())

app.use("/api/auth" ,authLimiter,authRouter)
app.use("/api/user",userRouter)
app.use("/api/interview",interviewRouter)
app.use("/api/payment",paymentRouter)
app.use("/api/tts",ttsRouter)
app.use("/api/rating",ratingRouter)

app.use((req,res)=>res.status(404).json({message:"Not found"}))

app.use((err,req,res,next)=>{
    const status=Number.isInteger(err?.status) && err.status>=400 && err.status<500 ? err.status : 500
    if(status===500) console.error("Unhandled error:",err)
    const message=status===500 ? "Something went wrong" : status===413 ? "Request is too large" : "Invalid request"
    res.status(status).json({message})
})

export default app
