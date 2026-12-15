import { baseApi } from '../../services/api/baseApi'

export const contactApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getPublicContact: builder.query({ query: () => '/inquiries/contact', providesTags: ['PublicContact'] }),
    submitInquiry: builder.mutation({ query: (body) => ({ url: '/inquiries', method: 'POST', body }), invalidatesTags: ['Inquiry'] }),
    listInquiries: builder.query({ query: (params) => ({ url: '/inquiries', params }), providesTags: ['Inquiry'] }),
    updateInquiry: builder.mutation({ query: ({ id, ...body }) => ({ url: `/inquiries/${id}`, method: 'PATCH', body }), invalidatesTags: ['Inquiry'] }),
    getInquiry: builder.query({ query: (id) => `/inquiries/${id}`, providesTags: ['Inquiry'] }),
    replyInquiry: builder.mutation({ query: ({ id, body }) => ({ url: `/inquiries/${id}/replies`, method: 'POST', body: { body } }), invalidatesTags: ['Inquiry'] }),
    getGuestInquiry: builder.query({ query: ({ reference, token }) => ({ url: `/inquiries/public/${reference}`, params: { token } }) }),
    replyGuestInquiry: builder.mutation({ query: ({ reference, token, body }) => ({ url: `/inquiries/public/${reference}/replies`, method: 'POST', params: { token }, body: { body } }) }),
  }),
})

export const { useGetPublicContactQuery, useSubmitInquiryMutation, useListInquiriesQuery, useUpdateInquiryMutation, useGetInquiryQuery, useReplyInquiryMutation, useGetGuestInquiryQuery, useReplyGuestInquiryMutation } = contactApi
