import mongoose from 'mongoose';
const questionsSchema= new mongoose .Schema({
   question:String,
   difficulty:String,
   timeLimit:Number,
   answer:String,
   feedback:String,
   kind:String,
   score:{type: Number,default:0},
   confidence:{type: Number,default:0},
   communication:{type: Number,default:0},
   correctness:{type: Number,default:0},

})
const interviewSchema=new mongoose.Schema({
    userId:{
        type:mongoose.Schema.Types.ObjectId,
        ref:"User",
        required:true
    },
        role:{
           type:String,
           requried:true,
        },
        experience:{
            type:String,
            requried:true
        },
        mode:{
            type:String,
            enum:["HR" , "Technical"],
            requried:true
        },
        resumeText:{
            type:String

        },
        questions:[questionsSchema],
        live:{type:Boolean, default:false},
        startedAt:Date,
        durationSec:Number,
        turnLockAt:Date,
        finalScore:{type:Number, default:0},
        status:{
            type:String,
            enum:["Incompleted","completed"],
            default:"Incompleted"
        }
},{timestamps:true})


interviewSchema.index({ userId: 1, createdAt: -1 })

const Interview=mongoose.model("Interview",interviewSchema)

export default Interview
