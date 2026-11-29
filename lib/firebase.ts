import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";

const firebaseConfig = {
  apiKey: "AIzaSyBHQ0XL_5oR-kN_0lGDLw34yZOWfPBDlMA",
  authDomain: "zodix-fa5a1.firebaseapp.com",
  projectId: "zodix-fa5a1",
  storageBucket: "zodix-fa5a1.firebasestorage.app",
  messagingSenderId: "33437438126",
  appId: "1:33437438126:web:07c951ec2903b88504dd3f",
  measurementId: "G-9151Q7ND5V"
};

export const firebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
