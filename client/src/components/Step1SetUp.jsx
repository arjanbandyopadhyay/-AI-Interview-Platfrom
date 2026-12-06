import { motion } from "motion/react";
import { useState } from "react";
import axios from 'axios'
import {
  FaUserTie,
  FaChartLine,
  FaBriefcase,
  FaFileUpload,
  FaMicrophoneAlt
} from "react-icons/fa"
import { ServerUrl } from "../App";
import { useDispatch, useSelector } from "react-redux";
import { setUserData } from "../redux/userSlice";
import { unlockAudio } from "../utils/ttsPlayer";


function Step1SetUp({ onStart }) {
  const { userData } = useSelector((state) => state.user)
  const dispatch = useDispatch()
  const [role, setRole] = useState("");
  const [experience, setExperience] = useState("");
  const [mode, setMode] = useState("Technical");
  const [resumeFile, setResumeFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [projects, setProjects] = useState([]);
  const [skills, setSkills] = useState([]);
  const [resumeText, setResumeText] = useState("");
  const [analysisDone, setAnalysisDone] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState("");

  const canStart = role.trim() !== "" && experience.trim() !== "" && !loading;

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== "application/pdf") {
      setError("Please upload your resume as a PDF file.");
      e.target.value = "";
      return;
    }
    setError("");
    setResumeFile(file);
    e.target.value = "";
  };

  const handleUploadResume = async () => {
    if (!resumeFile || analyzing) return;
    setAnalyzing(true)
    setError("")
    const formData = new FormData()
    formData.append("resume", resumeFile)
    try {
      const result = await axios.post(ServerUrl + "/api/interview/resume", formData, { withCredentials: true })
      setRole(result.data.role || "")
      setExperience(result.data.experience || "")
      setProjects(result.data.projects || []);
      setSkills(result.data.skills || [])
      setResumeText(result.data.resumeText || "")
      setAnalysisDone(true)
    } catch (err) {
      console.log(err)
      setError(err?.response?.data?.message || "Could not analyse the resume. Please try again.")
    } finally {
      setAnalyzing(false)
    }
  }

  const resetResume = () => {
    setAnalysisDone(false)
    setResumeFile(null)
    setProjects([])
    setSkills([])
    setResumeText("")
  }

  const handleStart = async () => {
    if (!canStart) return;
    unlockAudio(); 
    setError("")
    setLoading(true)
    try {
      const result = await axios.post(
        ServerUrl + "/api/interview/generate-questions",
        { role, experience, mode, resumeText, projects, skills },
        { withCredentials: true }
      )
      if (userData) {
        dispatch(setUserData({ ...userData, credits: result.data.creditsLeft }))
      }
      setLoading(false)
      onStart(result.data)
    } catch (err) {
      console.log(err)
      setLoading(false)
      setError(err?.response?.data?.message || "Could not start the interview. Please try again.")
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.6 }}
      className="min-h-dvh flex items-start md:items-center justify-center bg-gradient-to-br from-gray-100 to-gray-200 px-4 py-6 md:py-10">

      <div className="w-full max-w-6xl bg-white rounded-3xl shadow-2xl grid md:grid-cols-2 overflow-clip">

        {/* Left panel: desktop only, so phones go straight to the form */}
        <motion.div
          initial={{ opacity: 0, x: -80 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.7 }}
          className="hidden md:flex relative bg-gradient-to-br from-green-50 to-green-100 p-12 flex-col justify-center">
          <h2 className="text-4xl font-bold text-gray-800 mb-6">
            Start Your AI Interview
          </h2>
          <p className="text-gray-600 mb-10">
            Practice real interview scenarios powered by AI
          </p>

          <div className="space-y-5">
            {
              [
                {
                  icon: <FaUserTie className="text-green-600 text-xl" />,
                  text: "Choose Role & Experience"
                }, {
                  icon: <FaMicrophoneAlt className="text-green-600 text-xl" />,
                  text: "Smart Voice Interview"
                }, {
                  icon: <FaChartLine className="text-green-600 text-xl" />,
                  text: "Performance Analytics"
                }
              ].map((item, index) => (
                <motion.div key={index}
                  initial={{ y: 30, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ delay: 0.3 + index * 0.15 }}
                  whileHover={{ scale: 1.03 }}
                  className="flex items-center space-x-4 bg-white shadow-sm p-4 rounded-xl cursor-pointer">
                  {item.icon}
                  <span className="text-gray-700 font-medium">{item.text}</span>
                </motion.div>
              ))
            }
          </div>
        </motion.div>

        {/* Right panel: the form */}
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="p-6 sm:p-8 md:p-12 bg-white flex flex-col">

          {/* Short heading for phones */}
          <div className="md:hidden mb-6">
            <h1 className="text-2xl font-bold text-gray-800">Start Your AI Interview</h1>
            <p className="text-sm text-gray-600 mt-1">Practice real interview scenarios powered by AI</p>
          </div>
          <h2 className="hidden md:block text-3xl font-bold text-gray-800 mb-8">
            Interview Setup
          </h2>

          <div className="space-y-5 md:space-y-6">
            <div className="relative">
              <FaUserTie className="absolute top-4 left-4 text-gray-400" />
              <input
                type="text"
                aria-label="Role"
                autoComplete="off"
                placeholder="Enter Role (e.g. Frontend Developer)"
                className="w-full pl-12 pr-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-green-500 outline-none transition"
                onChange={(e) => setRole(e.target.value)} value={role} />
            </div>

            <div className="relative">
              <FaBriefcase className="absolute top-4 left-4 text-gray-400" />
              <input
                type="text"
                aria-label="Experience"
                autoComplete="off"
                placeholder="Experience (e.g. Fresher, 2 years)"
                className="w-full pl-12 pr-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-green-500 outline-none transition"
                onChange={(e) => setExperience(e.target.value)} value={experience} />
            </div>

            <select
              aria-label="Interview type"
              value={mode}
              onChange={(e) => setMode(e.target.value)}
              className="w-full py-3 px-4 border border-gray-200 rounded-xl focus:ring-2 focus:ring-green-500 outline-none transition bg-white">
              <option value="Technical">Technical Interview</option>
              <option value="HR">HR Interview</option>
            </select>

            {!analysisDone && (
              <motion.div
                whileHover={{ scale: 1.02 }}
                role="button"
                tabIndex={0}
                onClick={() => document.getElementById("resumeUpload").click()}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    document.getElementById("resumeUpload").click();
                  }
                }}
                className="border-2 border-dashed border-gray-300 rounded-xl p-6 sm:p-8 text-center cursor-pointer hover:border-green-500 hover:bg-green-50 transition">
                <FaFileUpload className="text-4xl mx-auto text-green-600 mb-3" />
                <input type="file" accept="application/pdf" id="resumeUpload"
                  className="hidden"
                  onChange={handleFileChange} />
                <p className="text-gray-600 font-medium break-words">
                  {resumeFile ? resumeFile.name : "Click to upload your resume (PDF)"}
                </p>
                {!resumeFile && (
                  <p className="text-xs text-gray-400 mt-1">Optional: it fills in your role and skills automatically</p>
                )}
                {resumeFile && (
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.02 }}
                    disabled={analyzing}
                    onClick={(e) => { e.stopPropagation(); handleUploadResume() }}
                    className="mt-4 bg-gray-900 text-white px-5 py-2 rounded-lg hover:bg-gray-800 transition disabled:opacity-60 disabled:cursor-not-allowed">
                    {analyzing ? "Analyzing..." : "Analyze Resume"}
                  </motion.button>
                )}
              </motion.div>
            )}

            {analysisDone && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-gray-50 border border-gray-200 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-lg font-semibold text-gray-800">
                    Analysis Result
                  </h3>
                  <button
                    type="button"
                    onClick={resetResume}
                    className="text-sm text-gray-500 hover:text-gray-800 underline">
                    Use a different resume
                  </button>
                </div>
                {projects.length > 0 && (
                  <div>
                    <p className="font-medium text-gray-700 mb-1">
                      Projects:
                    </p>
                    <ul className="list-disc list-inside text-gray-600 space-y-1">
                      {projects.map((p, i) => (
                        <li key={i}>{p}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {skills.length > 0 && (
                  <div>
                    <p className="font-medium text-gray-700 mb-2">
                      Skills:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {skills.map((s, i) => (
                        <span key={i}
                          className="bg-green-100 text-green-700 px-3 py-1 rounded-full text-sm">{s}</span>
                      ))}
                    </div>
                  </div>
                )}
              </motion.div>
            )}
          </div>

          
          <div className="sticky bottom-0 mt-6 -mx-6 sm:-mx-8 md:-mx-12 px-6 sm:px-8 md:px-12 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:pb-0 bg-white/95 backdrop-blur border-t border-gray-100 md:border-0 md:bg-transparent">
            {error && (
              <p className="mb-3 text-sm text-red-600 text-center" role="alert">{error}</p>
            )}
            {!loading && (role.trim() === "" || experience.trim() === "") && (
              <p className="mb-2 text-xs text-gray-500 text-center">
                Enter a role and your experience, or upload your resume to fill them in.
              </p>
            )}
            <motion.button
              type="button"
              onClick={handleStart}
              disabled={!canStart}
              whileHover={canStart ? { scale: 1.03 } : undefined}
              whileTap={canStart ? { scale: 0.95 } : undefined}
              className="w-full bg-green-600 hover:bg-green-700 disabled:bg-gray-400 disabled:hover:bg-gray-400 disabled:cursor-not-allowed text-white py-3 rounded-full text-lg font-semibold transition duration-300 shadow-md cursor-pointer">
              {loading ? "Preparing your interview..." : "Start Interview"}
            </motion.button>
            {loading && (
              <p className="mt-2 text-xs text-gray-500 text-center">
                Generating your questions. This can take up to a minute if the server is waking up.
              </p>
            )}
          </div>
        </motion.div>

      </div>
    </motion.div>
  )
}

export default Step1SetUp
