import { CitizenDashboardData, CityAdminDashboardData, ContractorDashboardResponse, DepartmentOfficerDashboardData, ModeratorDashboardData } from "@/types/dashboardTypes";
import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import axios, { AxiosError } from "axios";

const SERVER_URL = `${process.env.NEXT_PUBLIC_SERVER_URL}/api/dashboard`

export const citizenDashboard = createAsyncThunk(
    "dashboard/citizen",
    async (_: null, { rejectWithValue }) => {
        try {
            const res = await axios.get(`${SERVER_URL}/citizen`, {
                withCredentials: true
            })
            return res.data
        } catch (error) {
            const err = error as AxiosError<any>
            return rejectWithValue(err?.response?.data || "Something went wrong")
        }
    }
)

export const moderatorDashboard = createAsyncThunk(
    "dashboard/moderator",
    async (_: null, { rejectWithValue }) => {
        try {
            const res = await axios.get(`${SERVER_URL}/moderator`, {
                withCredentials: true
            })
            return res.data
        } catch (error) {
            const err = error as AxiosError<any>
            return rejectWithValue(err?.response?.data || "Something went wrong")
        }
    }
)

export const officerDashboard = createAsyncThunk(
    "dashboard/officer",
    async (_: null, { rejectWithValue }) => {
        try {
            const res = await axios.get(`${SERVER_URL}/officer`, {
                withCredentials: true
            })
            return res.data
        } catch (error) {
            const err = error as AxiosError<any>
            return rejectWithValue(err?.response?.data || "Something went wrong")
        }
    }
)

export const cityAdminDashboard = createAsyncThunk(
    "dashboard/city-admin",
    async (_: null, { rejectWithValue }) => {
        try {
            const res = await axios.get(`${SERVER_URL}/city-admin`, {
                withCredentials: true
            })
            return res.data
        } catch (error) {
            const err = error as AxiosError<any>
            return rejectWithValue(err?.response?.data || "Something went wrong")
        }
    }
)

export const contractorDashboard = createAsyncThunk(
    "dashboard/contractor",
    async (_: null, { rejectWithValue }) => {
        try {
            const res = await axios.get(`${SERVER_URL}/contractor`, {
                withCredentials: true
            })
            return res.data
        } catch (error) {
            const err = error as AxiosError<any>
            return rejectWithValue(err?.response?.data || "Something went wrong")
        }
    }
)

export interface initialStateTypes {
    citizen: CitizenDashboardData | null
    moderator: ModeratorDashboardData | null
    officer: DepartmentOfficerDashboardData | null
    admin: CityAdminDashboardData | null
    contractor: ContractorDashboardResponse | null
}

const initialState: initialStateTypes = {
    citizen: null,
    moderator: null,
    officer: null,
    admin: null,
    contractor: null
}

const dashboardSlice = createSlice({
    name: "dashboard",
    initialState,
    reducers: {},
    extraReducers: (builder) => {
        builder
            .addCase(citizenDashboard.fulfilled, (state, action) => {
                state.citizen = action.payload.data
            })
        builder
            .addCase(moderatorDashboard.fulfilled, (state, action) => {
                state.moderator = action.payload.data
            })
        builder
            .addCase(officerDashboard.fulfilled, (state, action) => {
                state.officer = action.payload.data
            })
        builder
            .addCase(cityAdminDashboard.fulfilled, (state, action) => {
                state.admin = action.payload.data
            })
        builder
            .addCase(contractorDashboard.fulfilled, (state, action) => {
                state.contractor = action.payload.data
            })
    },
})

export default dashboardSlice.reducer