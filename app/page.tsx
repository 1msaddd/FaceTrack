"use client";
import { useState, useRef, useCallback, useEffect } from "react";
import Webcam from "react-webcam";
import axios from "axios";

// --- Types ---
interface VerifyResponse { match: boolean; user: string; distance: number; }
interface CheckPoseResponse { correct: boolean; detected: string; }

export default function Home() {
  const webcamRef = useRef<Webcam>(null);
  const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";

  // --- STATE ---
  const [view, setView] = useState<"HOME" | "REGISTER" | "VERIFY">("HOME");
  
  // Registration
  const [regName, setRegName] = useState("");
  const [isRegistering, setIsRegistering] = useState(false);
  const [regStep, setRegStep] = useState(0); 
  const [capturedImages, setCapturedImages] = useState<Blob[]>([]);
  const [regStatus, setRegStatus] = useState("Ready");
  const [regWarning, setRegWarning] = useState("");
  
  // STABILIZER
  const [holdCount, setHoldCount] = useState(0); 
  const REQUIRED_HOLD_COUNT = 2;

  // 🔒 SAFETY LOCK
  const isProcessingStep = useRef(false);

  // Verification
  const [verifyStatus, setVerifyStatus] = useState("Initializing...");
  const [verifyColor, setVerifyColor] = useState("#000");
  const [lastVerifiedUser, setLastVerifiedUser] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);

  // Alert/Notification
  const [notification, setNotification] = useState<{message: string; type: 'success' | 'error'} | null>(null);

  const captureFrame = useCallback(async () => {
    if (!webcamRef.current?.video || webcamRef.current.video.readyState !== 4) return null;
    const imageSrc = webcamRef.current.getScreenshot();
    if (!imageSrc) return null;
    return await fetch(imageSrc).then((res) => res.blob());
  }, [webcamRef]);

  const showNotification = (message: string, type: 'success' | 'error') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 4000);
  };

  const REG_STEPS = [
    { label: "Look Front", value: "Front" },
    { label: "Turn Head Left", value: "Left" },
    { label: "Turn Head Right", value: "Right" }
  ];

  // Registration Loop
  useEffect(() => {
    let timer: NodeJS.Timeout;

    const checkPoseLoop = async () => {
      if (view !== "REGISTER" || !isRegistering || regStep >= 3) return;
      if (isProcessingStep.current) {
        timer = setTimeout(checkPoseLoop, 200);
        return;
      }

      try {
        const blob = await captureFrame();
        if (blob) {
          const formData = new FormData();
          formData.append("file", blob, "check.jpg");
          formData.append("target", REG_STEPS[regStep].value);

          const res = await axios.post<CheckPoseResponse>(`${API_URL}/check-pose`, formData);
          
          if (res.data.correct) {
            setRegWarning("");
            
            setHoldCount(prev => {
                const newCount = prev + 1;
                
                if (newCount >= REQUIRED_HOLD_COUNT && !isProcessingStep.current) {
                    isProcessingStep.current = true;
                    
                    setCapturedImages(prevImgs => [...prevImgs, blob]);
                    setRegStatus(`✅ Captured ${REG_STEPS[regStep].label}!`);
                    
                    setTimeout(() => {
                        setRegStep(current => current + 1);
                        isProcessingStep.current = false;
                        setHoldCount(0);
                    }, 500);
                    
                    return 0;
                }
                
                setRegStatus(`Hold still... ${newCount}/${REQUIRED_HOLD_COUNT}`);
                return newCount;
            });
          } else {
            setHoldCount(0);
            setRegWarning(`Please ${REG_STEPS[regStep].label}`);
          }
        }
      } catch (err) {
        console.error(err);
      }
      
      timer = setTimeout(checkPoseLoop, 1000);
    };

    if (isRegistering) checkPoseLoop();
    return () => clearTimeout(timer);
  }, [view, isRegistering, regStep]); 

  useEffect(() => {
    if (regStep === 3 && isRegistering) {
        finishRegistration();
    }
  }, [regStep, isRegistering]);

  const finishRegistration = async () => {
    setRegStatus("🚀 Uploading Data...");
    try {
      const formData = new FormData();
      formData.append("name", regName);
      capturedImages.forEach((blob, i) => formData.append("files", blob, `pose_${i}.jpg`));
      
      await axios.post(`${API_URL}/register`, formData);
      showNotification(`User ${regName} registered successfully!`, 'success');
      goHome();
    } catch (error) {
      showNotification("Registration failed - Backend error", 'error');
      goHome();
    }
  };

  // Verification Loop
  useEffect(() => {
    let timer: NodeJS.Timeout;

    const verifyLoop = async () => {
      if (view !== "VERIFY" || !isScanning) return;

      setVerifyStatus("Scanning...");
      setVerifyColor("#6b7280");

      try {
        const blob = await captureFrame();
        if (blob) {
            const formData = new FormData();
            formData.append("file", blob, "verify.jpg");
            const res = await axios.post<VerifyResponse>(`${API_URL}/verify`, formData);
            if (res.data.match) {
                setVerifyStatus(`Welcome, ${res.data.user}`);
                setVerifyColor("#10b981");
                setLastVerifiedUser(res.data.user);
                setIsScanning(false); // Stop scanning
                return;
            }
        }
      } catch (error) { console.error(error); }

      timer = setTimeout(verifyLoop, 1000);
    };

    if (isScanning) verifyLoop();
    return () => clearTimeout(timer);
  }, [view, isScanning]);

  const goHome = () => {
    setView("HOME");
    setRegName("");
    setRegStep(0);
    setCapturedImages([]);
    setHoldCount(0);
    setIsScanning(false);
    setLastVerifiedUser(null);
    setIsRegistering(false);
    isProcessingStep.current = false;
  };

  const handleStartRegister = () => {
      if (!regName) {
        showNotification("Please enter a name first!", 'error');
        return;
      }
      setIsRegistering(true);
      setRegStatus("Look at camera...");
  };

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Notification Toast */}
      {notification && (
        <div className="fixed top-4 right-4 z-50 animate-slide-in">
          <div className={`px-6 py-4 rounded-lg shadow-lg border ${
            notification.type === 'success' 
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800' 
              : 'bg-red-50 border-red-200 text-red-800'
          }`}>
            <div className="flex items-center gap-3">
              <span className="text-xl">{notification.type === 'success' ? '✓' : '✕'}</span>
              <p className="font-medium">{notification.message}</p>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="border-b border-gray-200 bg-white">
        <div className="max-w-6xl mx-auto px-8 py-4 flex justify-between items-center">
          <h1 className="text-xl font-semibold text-gray-900">
            <span className="text-blue-600">Face</span>Track
          </h1>
          <button 
            onClick={goHome}
            className={`px-4 py-2 text-sm text-gray-700 hover:text-gray-900 border border-gray-300 rounded-md hover:bg-gray-50 transition-colors ${
              view === "HOME" ? "invisible" : ""
            }`}
          >
            ← Back
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-6xl mx-auto px-8 py-16">
        {view === "HOME" && (
          <div className="max-w-2xl mx-auto">
            <div className="text-center mb-16">
              <h2 className="text-4xl font-bold text-gray-900 mb-4">
                Facial Recognition System
              </h2>
              <p className="text-gray-600">
                Register new users or verify identity
              </p>
            </div>
            
            <div className="grid grid-cols-2 gap-6">
              <button 
                onClick={() => setView("REGISTER")}
                className="p-12 border-2 border-blue-200 bg-blue-50 rounded-lg hover:border-blue-400 hover:bg-blue-100 transition-colors text-center group"
              >
                <div className="text-5xl mb-4">👤</div>
                <h3 className="text-xl font-semibold text-gray-900 mb-2">Register</h3>
                <p className="text-sm text-gray-600">Create new profile</p>
              </button>

              <button 
                onClick={() => { setView("VERIFY"); setIsScanning(true); }}
                className="p-12 border-2 border-emerald-200 bg-emerald-50 rounded-lg hover:border-emerald-400 hover:bg-emerald-100 transition-colors text-center group"
              >
                <div className="text-5xl mb-4">✓</div>
                <h3 className="text-xl font-semibold text-gray-900 mb-2">Verify</h3>
                <p className="text-sm text-gray-600">Check attendance</p>
              </button>
            </div>
          </div>
        )}

        {view === "REGISTER" && (
          <div className="max-w-3xl mx-auto">
            {isRegistering && (
              <div className="mb-8">
                <h2 className="text-2xl font-semibold text-gray-900 mb-6">
                  {regStep < 3 ? `${REG_STEPS[regStep]?.label}` : "Processing"}
                </h2>
                
                {/* Step indicator */}
                <div className="flex gap-2 mb-8">
                  {[0, 1, 2].map((i) => (
                    <div 
                      key={i}
                      className={`h-1 flex-1 rounded ${i <= regStep ? 'bg-blue-600' : 'bg-gray-200'}`}
                    />
                  ))}
                </div>
              </div>
            )}

            {!isRegistering ? (
              <div className="space-y-6">
                <div className="text-center mb-8">
                  <h2 className="text-2xl font-semibold text-gray-900 mb-2">Register New User</h2>
                  <p className="text-gray-600">Enter your name to begin registration</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-900 mb-2">
                    Full Name
                  </label>
                  <input 
                    type="text" 
                    placeholder="Enter name" 
                    value={regName} 
                    onChange={(e) => setRegName(e.target.value)}
                    className="w-full px-4 py-3 bg-white border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-gray-900"
                  />
                </div>
                <button 
                  onClick={handleStartRegister}
                  className="w-full py-3 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors font-medium"
                >
                  Start Registration
                </button>
              </div>
            ) : (
              <div>
                <div className="relative border-2 rounded-lg overflow-hidden mx-auto" style={{ borderColor: holdCount > 0 ? '#2563eb' : '#e5e7eb', maxWidth: '678px' }}>
                  <Webcam 
                    audio={false} 
                    ref={webcamRef} 
                    screenshotFormat="image/jpeg" 
                    width={678} 
                    height={510}
                    className="w-full transform scale-x-[-1]"
                  />
                  <div className="absolute top-0 left-0 right-0 h-1 bg-gray-200">
                    <div 
                      className="h-full bg-blue-600 transition-all duration-300"
                      style={{ width: `${(holdCount / REQUIRED_HOLD_COUNT) * 100}%` }}
                    />
                  </div>
                  <div className="absolute bottom-0 left-0 right-0 bg-white/95 p-4 text-center border-t border-gray-200">
                    <p className="text-sm font-medium text-gray-900">
                      {regWarning || regStatus}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {view === "VERIFY" && (
          <div className="max-w-3xl mx-auto text-center">
            <h2 
              className="text-3xl font-semibold mb-8 transition-colors"
              style={{ color: verifyColor }}
            >
              {verifyStatus}
            </h2>
            
            <div 
              className="inline-block border-4 rounded-lg overflow-hidden transition-colors"
              style={{ borderColor: verifyColor }}
            >
              <Webcam 
                audio={false} 
                ref={webcamRef} 
                screenshotFormat="image/jpeg" 
                width={642} 
                height={480}
                className="transform scale-x-[-1]"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}