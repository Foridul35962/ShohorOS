import redis from "../config/redis.js";
import { DISTRICTS } from "../constant/common.js";
import ApiErrors from "../helpers/ApiErrors.js";
import AsyncHandler from "../helpers/AsyncHandler.js";
import { check, validationResult } from "express-validator"
import Users from "../models/Users.model.js";
import RequestUsers from "../models/RequestUsers.model.js";
import bcrypt from "bcryptjs";
import {
    generateAdminCreatedUserOTPEmail,
    generateCitizenVerificationEmail,
    generateContractorRegistrationEmail,
    generateForgotPasswordEmail,
    generateStaffInvitationEmail,
    sendBrevoMail
} from "../config/mail.js";
import ApiResponse from "../helpers/ApiResponse.js";
import crypto from "crypto"
import jwt from "jsonwebtoken";
import Company from "../models/Company.model.js";
import RequestCompany from "../models/RequestCompany.model.js";
import cloudinary from "../config/cloudinary.js";
import uploadToCloudinary from "../utils/uploadToCloudinary.js";

export const registrationCitizen = [
    check("name")
        .trim()
        .notEmpty()
        .withMessage("name is required"),
    check("email")
        .trim()
        .isEmail()
        .withMessage("email is invalid"),
    check("phoneNumber")
        .trim()
        .isMobilePhone("bn-BD")
        .withMessage("phone number is invalid"),
    check("password")
        .notEmpty()
        .withMessage("password is required")
        .trim()
        .isLength({ min: 8 })
        .withMessage('password must be at least 8 characters')
        .matches(/[a-zA-Z]/)
        .withMessage('password must contain a letter')
        .matches(/[0-9]/)
        .withMessage('password must contain a number'),
    check("district")
        .notEmpty()
        .withMessage("district is required")
        .isIn(DISTRICTS)
        .withMessage("invalid districts"),

    AsyncHandler(async (req, res) => {
        const error = validationResult(req)
        if (!error.isEmpty()) {
            throw new ApiErrors(400, "invalid data", error.array() as unknown as never[])
        }
        const { name, email, password, phoneNumber, district } = req.body

        const limitKey = `authLimit:${email}`

        const count = await redis.incr(limitKey)

        if (count === 1) {
            await redis.expire(limitKey, 1800)
        }

        if (count > 10) {
            throw new ApiErrors(429, 'too many request')
        }

        const existingUser = await Users.findOne({
            $or: [
                { email },
                { phoneNumber }
            ]
        })

        if (existingUser) {
            throw new ApiErrors(400, "user is already registered")
        }

        const dublicateUser = await RequestUsers.findOne({
            $or: [
                { email },
                { phoneNumber }
            ]
        })

        if (dublicateUser) {
            throw new ApiErrors(400, "user already requested. wait for admin response")
        }

        const hashPass = await bcrypt.hash(password, 12)

        const otp = crypto.randomInt(100000, 1000000).toString();

        const coolDownKey = `coolDownMail:${email}`

        const ttl = await redis.ttl(coolDownKey)

        if (ttl > 0) {
            throw new ApiErrors(429, `please wait ${ttl}s because you try too many time`)
        }

        const { subject, html } = generateCitizenVerificationEmail(name, otp);

        sendBrevoMail(email, subject, html)
            .then(async () => {
                await redis.set(coolDownKey, "1", "EX", 60)
            })
            .catch((err) => {
                console.log('mail send failed', err)
            })


        const redisKey = `userRegistration:${email}`

        await redis.set(redisKey,
            JSON.stringify({
                name: name,
                email: email,
                password: hashPass,
                phoneNumber: phoneNumber,
                district: district,
                role: "citizen",
                otp: otp
            }), "EX", 300
        )

        return res
            .status(200)
            .json(
                new ApiResponse(200, {}, "user registration send otp successfully")
            )
    })
]

export const verifyCitizen = AsyncHandler(async (req, res) => {
    const { email, otp } = req.body
    const redisKey = `userRegistration:${email}`

    const limitKey = `authLimit:${email}`

    const count = await redis.incr(limitKey)

    if (count === 1) {
        await redis.expire(limitKey, 1800)
    }

    if (count > 10) {
        throw new ApiErrors(429, 'too many request')
    }

    const redisUser = await redis.get(redisKey)
    if (!redisUser) {
        throw new ApiErrors(400, "otp is expired")
    }

    const user = JSON.parse(redisUser)

    if (user.otp.toString() !== otp.toString()) {
        throw new ApiErrors(400, "otp is not matched")
    }

    const requestUser = await RequestUsers.create({
        name: user.name,
        email: user.email,
        phoneNumber: user.phoneNumber,
        district: user.district,
        password: user.password,
        role: "citizen",
    })

    if (!requestUser) {
        throw new ApiErrors(500, "user registration failed")
    }

    await redis.del(redisKey)

    return res
        .status(201)
        .json(
            new ApiResponse(201, {}, "user verify successfully")
        )
})

export const forgetPassword = AsyncHandler(async (req, res) => {
    const { email } = req.body

    const limitKey = `authLimit:${email}`

    const count = await redis.incr(limitKey)

    if (count === 1) {
        await redis.expire(limitKey, 1800)
    }

    if (count > 10) {
        throw new ApiErrors(429, 'too many request')
    }

    const user = await Users.findOne({ email })
    if (!user) {
        throw new ApiErrors(404, "user is not find")
    }

    const otp = crypto.randomInt(100000, 1000000).toString();

    const { subject, html } = generateForgotPasswordEmail(user.name, otp);

    try {
        await sendBrevoMail(email, subject, html)
    } catch (error) {
        throw new ApiErrors(500, "email send failed")
    }

    const coolDownKey = `coolDownMail:${email}`
    await redis.set(coolDownKey, "1", "EX", 60)

    const resetRedisKey = `resetPass:${email}`

    await redis.set(resetRedisKey,
        JSON.stringify({
            otp: otp
        }),
        "EX",
        300
    )

    return res
        .status(200)
        .json(
            new ApiResponse(200, {}, "forget password otp send successfully")
        )
})

export const verifyForgetPass = AsyncHandler(async (req, res) => {
    const { email, otp } = req.body

    const limitKey = `authLimit:${email}`

    const count = await redis.incr(limitKey)

    if (count === 1) {
        await redis.expire(limitKey, 1800)
    }

    if (count > 10) {
        throw new ApiErrors(429, 'too many request')
    }

    const resetRedisKey = `resetPass:${email}`

    const redisUser = await redis.get(resetRedisKey)
    if (!redisUser) {
        throw new ApiErrors(400, "otp is expired")
    }

    const user = JSON.parse(redisUser)

    if (user.otp.toString() !== otp) {
        throw new ApiErrors(400, "otp is not matched")
    }

    await redis.set(resetRedisKey,
        JSON.stringify({
            verified: true
        }),
        "EX", 300
    )

    return res
        .status(200)
        .json(
            new ApiResponse(200, {}, "otp verify successfully")
        )
})

export const resetPassword = [
    check("email")
        .trim()
        .isEmail()
        .withMessage("email is invalid"),
    check("password")
        .notEmpty()
        .withMessage("password is required")
        .trim()
        .isLength({ min: 8 })
        .withMessage('password must be at least 8 characters')
        .matches(/[a-zA-Z]/)
        .withMessage('password must contain a letter')
        .matches(/[0-9]/)
        .withMessage('password must contain a number'),

    AsyncHandler(async (req, res) => {
        const error = validationResult(req)
        if (!error.isEmpty()) {
            throw new ApiErrors(400, "invalid value", error.array() as unknown as never[])
        }

        const { email, password } = req.body

        const resetRedisKey = `resetPass:${email}`

        const redisUser = await redis.get(resetRedisKey)
        if (!redisUser) {
            throw new ApiErrors(410, 'time expired, try again')
        }

        const validationUser = JSON.parse(redisUser)
        if (!validationUser.verified) {
            throw new ApiErrors(401, 'email is not verified')
        }

        const hassPass = await bcrypt.hash(password, 12)

        const user = await Users.findOneAndUpdate(
            { email },
            { password: hassPass },
            { new: true }
        )

        if (!user) {
            throw new ApiErrors(500, "password reset failed")
        }

        const limitKey = `authLimit:${email}`
        await redis.del(limitKey)
        await redis.del(resetRedisKey)

        return res
            .status(200)
            .json(
                new ApiResponse(200, "password reset successfully")
            )
    })
]

export const login = [
    check("email")
        .trim()
        .isEmail()
        .withMessage("email is invalid"),
    check("password")
        .notEmpty()
        .withMessage("password is required")
        .trim()
        .isLength({ min: 8 })
        .withMessage('password does not matched')
        .matches(/[a-zA-Z]/)
        .withMessage('password does not matched')
        .matches(/[0-9]/)
        .withMessage('password does not matched'),

    AsyncHandler(async (req, res) => {
        const error = validationResult(req)
        if (!error.array()) {
            throw new ApiErrors(400, "invalid value", error.array() as unknown as never[])
        }

        const { email, password } = req.body
        const limitKey = `authLimit:${email}`

        const count = await redis.incr(limitKey)

        if (count === 1) {
            await redis.expire(limitKey, 1800)
        }

        if (count > 10) {
            throw new ApiErrors(429, 'too many request')
        }

        const user = await Users.findOne({
            email: email
        })
            .select("-profilePic.publicId -companyId")

        if (!user) {
            throw new ApiErrors(404, "user is not registered")
        }
        const isPasswordCorrect = await bcrypt.compare(password, user.password)

        if (!isPasswordCorrect) {
            throw new ApiErrors(400, "password is not matched")
        }

        const safeUser = user.toObject()
        const { password: _password, ...userWithoutPassword } = safeUser

        const token = jwt.sign({
            userId: user._id,
            role: user.role,
            district: user.district
        },
            process.env.TOKEN_SECRET!,
            { expiresIn: (process.env.TOKEN_EXPIRY ?? '1d') as NonNullable<jwt.SignOptions['expiresIn']> }
        )

        const tokenOption = {
            httpOnly: true,
            secure: true,
            sameSite: 'none' as const,
            maxAge: 10 * 24 * 60 * 60 * 1000
        }

        return res
            .status(200)
            .cookie('token', token, tokenOption)
            .json(
                new ApiResponse(200, userWithoutPassword, "user logged in successfully")
            )
    })
]

export const logOut = AsyncHandler(async (req, res) => {
    const tokenOption = {
        httpOnly: true,
        secure: true,
        sameSite: 'none' as const,
        maxAge: 10 * 24 * 60 * 60 * 1000
    }

    return res
        .status(200)
        .clearCookie('token', tokenOption)
        .json(
            new ApiResponse(200, {}, 'user logout successfully')
        )
})

export const registrationContractor = AsyncHandler(async (req, res) => {
    const { companyName, registrationNumber, description, address, name, email, password, phoneNumber } = req.body
    const limitKey = `authLimit:${email}`

    const count = await redis.incr(limitKey)

    if (count === 1) {
        await redis.expire(limitKey, 1800)
    }

    if (count > 10) {
        throw new ApiErrors(429, 'too many request')
    }

    const existingUser = await Users.findOne({
        $or: [
            { email },
            { phoneNumber }
        ]
    })

    if (existingUser) {
        throw new ApiErrors(400, "user is already registered")
    }

    const existingCompany = await Company.findOne({
        $or: [
            { companyName },
            { registrationNumber }
        ]
    })

    if (existingCompany) {
        throw new ApiErrors(400, "company is already registered")
    }

    const requestedCompany = await RequestCompany.findOne({
        $or: [
            { name },
            { email },
            { companyName },
            { registrationNumber }
        ]
    })

    if (requestedCompany) {
        throw new ApiErrors(400, "company is already requested")
    }

    const hashPass = await bcrypt.hash(password, 12)

    const otp = crypto.randomInt(100000, 1000000).toString();

    const coolDownKey = `coolDownMail:${email}`

    const ttl = await redis.ttl(coolDownKey)

    if (ttl > 0) {
        throw new ApiErrors(429, `please wait ${ttl}s because you try too many time`)
    }

    const { subject, html } = generateContractorRegistrationEmail({ userName: name, otp, companyName });

    sendBrevoMail(email, subject, html)
        .then(async () => {
            await redis.set(coolDownKey, "1", "EX", 60)
        })
        .catch((err) => {
            console.log('mail send failed', err)
        })


    const redisKey = `userRegistration:${email}`

    await redis.set(redisKey,
        JSON.stringify({
            name: name,
            email: email,
            password: hashPass,
            phoneNumber: phoneNumber,
            companyName,
            registrationNumber,
            description,
            address,
            otp: otp
        }), "EX", 300
    )

    return res
        .status(200)
        .json(
            new ApiResponse(200, {}, "company registration otp sended")
        )
})

export const verifyConstractor = AsyncHandler(async (req, res) => {
    const { email, otp } = req.body
    const redisKey = `userRegistration:${email}`

    const limitKey = `authLimit:${email}`

    const count = await redis.incr(limitKey)

    if (count === 1) {
        await redis.expire(limitKey, 1800)
    }

    if (count > 10) {
        throw new ApiErrors(429, 'too many request')
    }

    const redisUser = await redis.get(redisKey)
    if (!redisUser) {
        throw new ApiErrors(400, "otp is expired")
    }

    const user = JSON.parse(redisUser)

    if (user.otp.toString() !== otp.toString()) {
        throw new ApiErrors(400, "otp is not matched")
    }


    const requestUser = await RequestCompany.create({
        name: user.name,
        email: user.email,
        phoneNumber: user.phoneNumber,
        password: user.password,
        companyName: user.companyName,
        registrationNumber: user.registrationNumber,
        description: user.description,
        address: user.address
    })

    if (!requestUser) {
        throw new ApiErrors(500, "user registration failed")
    }

    await redis.del(redisKey)

    return res
        .status(201)
        .json(
            new ApiResponse(201, {}, "constractor verfiy successfully")
        )
})

export const fetchUser = AsyncHandler(async (req, res) => {
    const userId = req.user?._id

    const redisKey = `profile:${userId}`
    const redisUser = await redis.get(redisKey)

    let user

    if (redisUser) {
        user = JSON.parse(redisUser)
    } else {
        user = await Users.findById(userId)
            .select("-password -profilePic.publicId -companyId")

        if (!user) {
            throw new ApiErrors(404, "user not found")
        }

        await redis.set(redisKey,
            JSON.stringify(user),
            "EX", 300
        )
    }

    return res
        .status(200)
        .json(
            new ApiResponse(200, user, 'user fetch successfully')
        )
})

export const resendOtp = AsyncHandler(async (req, res) => {
    const { email, topic } = req.body

    if (!["registrationCitizen", "registrationContractor", "addMembers", "forgotPass", "addStaff"].includes(topic)) {
        throw new ApiErrors(400, "invalid topic")
    }

    const limitKey = `authLimit:${email}`

    const count = await redis.incr(limitKey)
    if (count === 1) {
        await redis.expire(limitKey, 1800)
    }

    if (count > 10) {
        throw new ApiErrors(429, 'too many request')
    }

    const coolDownKey = `coolDownMail:${email}`
    const ttl = await redis.ttl(coolDownKey)

    if (ttl > 0) {
        throw new ApiErrors(429, `please wait ${ttl}s before resending OTP`)
    }

    const otp = crypto.randomInt(100000, 1000000).toString();

    let mailData: { html: string, subject: string };

    if (topic === "registrationCitizen") {
        const redisKey = `userRegistration:${email}`
        const redisValue = await redis.get(redisKey)
        if (!redisValue) {
            throw new ApiErrors(400, 'value is expired, try again')
        }

        const user = JSON.parse(redisValue)

        await redis.set(redisKey,
            JSON.stringify({
                name: user.name,
                email: user.email,
                password: user.password,
                phoneNumber: user.phoneNumber,
                district: user.district,
                role: user.role,
                otp: user.otp
            }), "EX", 300
        )

        mailData = generateCitizenVerificationEmail(user.name, otp)

    } else if (topic === "registrationContractor") {
        const redisKey = `userRegistration:${email}`
        const redisValue = await redis.get(redisKey)
        if (!redisValue) {
            throw new ApiErrors(400, 'value is expired, try again')
        }

        const user = JSON.parse(redisValue)

        await redis.set(redisKey,
            JSON.stringify({
                name: user.name,
                email: user.email,
                password: user.password,
                phoneNumber: user.phoneNumber,
                companyName: user.companyName,
                registrationNumber: user.registrationNumber,
                description: user.description,
                address: user.address,
                otp: user.otp
            }), "EX", 300
        )

        mailData = generateContractorRegistrationEmail({ userName: user.name, otp, companyName: user.companyName })

    } else if (topic === "addMembers") {
        const redisKey = `userRegistration:${email}`
        const redisValue = await redis.get(redisKey)
        if (!redisValue) {
            throw new ApiErrors(400, 'value is expired, try again')
        }

        const user = JSON.parse(redisValue)

        await redis.set(redisKey,
            JSON.stringify({
                name: user.name,
                email: user.email,
                password: user.hashPass,
                phoneNumber: user.phoneNumber,
                district: user.district,
                role: user.role,
                otp: user.otp
            }), "EX", 300
        )

        mailData = generateAdminCreatedUserOTPEmail({ userName: user.name, otp: otp, role: user.role })

    } else if (topic === "forgotPass") {
        const redisKey = `resetPass:${email}`
        const redisValue = await redis.get(redisKey)
        if (!redisValue) {
            throw new ApiErrors(400, 'value is expired, try again')
        }

        await redis.set(redisKey,
            JSON.stringify({
                otp: otp
            }),
            "EX",
            300
        )

        mailData = generateForgotPasswordEmail(email, otp)
    } else if (topic === "addStaff") {
        const redisKey = `userRegistration:${email}`
        const redisValue = await redis.get(redisKey)
        if (!redisValue) {
            throw new ApiErrors(400, 'value is expired, try again')
        }

        const user = JSON.parse(redisValue)

        await redis.set(redisKey,
            JSON.stringify({
                name: user.name,
                email: user.email,
                password: user.password,
                phoneNumber: user.phoneNumber,
                district: user.district,
                role: user.role,
                companyId: user.companyId,
                companyName: user.companyName,
                contractor: user.contractor,
                otp: otp
            }), "EX", 300
        )

        mailData = generateStaffInvitationEmail(
            user.name,
            user.companyName,
            user.otp
        );
    } else {
        throw new ApiErrors(400, 'invalid topic')
    }

    const { subject, html } = mailData
    sendBrevoMail(email, subject, html)
        .catch((err) => {
            console.log("mail send failed", err)
        })

    await redis.set(coolDownKey, "1", "EX", 60)

    return res
        .status(200)
        .json(
            new ApiResponse(200, {}, 'otp send successfully')
        )
})

export const changeProfilePic = AsyncHandler(async (req, res) => {
    const userId = req.user?._id;

    if (!userId) {
        throw new ApiErrors(401, "User is unauthorized");
    }

    const files = req.files;

    const file = Array.isArray(files)
        ? files[0]
        : files
            ? Object.values(files)[0]?.[0]
            : undefined;

    if (!file) {
        throw new ApiErrors(400, "Image is required");
    }

    if (!file.mimetype?.startsWith("image/")) {
        throw new ApiErrors(400, "Only image files are allowed");
    }

    const user = await Users.findById(userId)
        .select("profilePic");

    if (!user) {
        throw new ApiErrors(404, "User not found");
    }

    let uploadedImage: {
        secure_url: string;
        public_id: string;
    };

    // 1. Upload new image first
    try {
        const uploaded = await uploadToCloudinary(
            file.buffer,
            "ShohorOS"
        ) as {
            secure_url?: string;
            public_id?: string;
        };

        if (!uploaded?.secure_url || !uploaded?.public_id) {
            throw new Error("Invalid Cloudinary response");
        }

        uploadedImage = {
            secure_url: uploaded.secure_url,
            public_id: uploaded.public_id
        };

    } catch (error) {
        throw new ApiErrors(500, "Image upload failed");
    }

    const oldPublicId = user.profilePic?.publicId;

    // 2. Update database
    try {
        user.profilePic = {
            url: uploadedImage.secure_url,
            publicId: uploadedImage.public_id
        };

        await user.save();

    } catch (error) {

        // Rollback new uploaded image
        try {
            await cloudinary.uploader.destroy(
                uploadedImage.public_id
            );
        } catch (cleanupError) {
            console.error("New image cleanup failed:", cleanupError);
        }

        throw new ApiErrors(500, "Profile picture update failed");
    }

    // 3. Delete old image after successful database update
    if (oldPublicId) {
        try {
            await cloudinary.uploader.destroy(oldPublicId);
        } catch (error) {
            console.error("Old profile picture deletion failed:", error);
        }
    }

    return res
        .status(200)
        .json(
            new ApiResponse(
                200,
                { url: uploadedImage.secure_url },
                "Profile picture changed successfully"
            )
        );
});