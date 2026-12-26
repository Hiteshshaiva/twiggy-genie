import type { Access, CollectionConfig, PayloadRequest } from 'payload'

export const cities = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune']
export const diets = ['nonveg', 'veg', 'jain', 'eggetarian']
const deny = () => false
const appUser = ({ req }: Parameters<Access>[0]) =>
  req.user?.collection === 'users' ? req.user : null
const own: Access = (args) => {
  const user = appUser(args)
  return user ? { id: { equals: user.id } } : false
}
const owned: Access = (args) => {
  const user = appUser(args)
  return user ? { owner: { equals: user.id } } : false
}
export const commerceContext = Symbol('trusted commerce service')
const internal = ({ req }: { req: PayloadRequest }) =>
  req.user?.collection === 'users' && req.context.commerce === commerceContext
const editOwned: Access = (args) => (internal(args) ? owned(args) : false)

export const Users: CollectionConfig = {
  slug: 'users',
  auth: { tokenExpiration: 86400, maxLoginAttempts: 8 },
  admin: { hidden: true },
  access: { admin: deny, create: () => true, read: own, update: own, delete: deny },
  fields: [
    { name: 'city', type: 'select', options: cities, defaultValue: 'Bengaluru', required: true },
    { name: 'diet', type: 'select', options: diets, defaultValue: 'nonveg', required: true },
    { name: 'address', type: 'text', maxLength: 300 },
    { name: 'latitude', type: 'number', min: -90, max: 90 },
    { name: 'longitude', type: 'number', min: -180, max: 180 },
    { name: 'budget', type: 'number', defaultValue: 500, min: 1, max: 50000, required: true },
    {
      name: 'allergens',
      type: 'array',
      maxRows: 24,
      fields: [{ name: 'name', type: 'text', required: true, maxLength: 40 }],
    },
  ],
}

export const Restaurants: CollectionConfig = {
  slug: 'restaurants',
  admin: { useAsTitle: 'name' },
  access: {
    read: () => true,
    create: ({ req }) => req.user?.collection === 'admins',
    update: ({ req }) => req.user?.collection === 'admins',
    delete: deny,
  },
  fields: [
    { name: 'code', type: 'text', unique: true, required: true },
    { name: 'name', type: 'text', required: true },
    { name: 'city', type: 'select', options: cities, index: true, required: true },
    { name: 'cuisine', type: 'text', required: true },
    { name: 'description', type: 'textarea' },
    { name: 'openHours', type: 'text' },
    { name: 'priceBand', type: 'number', min: 1, max: 4 },
    { name: 'lat', type: 'number', required: true },
    { name: 'lng', type: 'number', required: true },
    { name: 'rating', type: 'number', required: true, min: 0, max: 5 },
    { name: 'open', type: 'checkbox', defaultValue: true },
    {
      name: 'menu',
      type: 'array',
      required: true,
      fields: [
        { name: 'code', type: 'text', required: true },
        { name: 'name', type: 'text', required: true },
        { name: 'vegType', type: 'select', options: ['veg', 'egg', 'nonveg'], required: true },
        { name: 'jain', type: 'checkbox' },
        { name: 'spice', type: 'number', min: 0, max: 5, required: true },
        { name: 'allergens', type: 'text', required: false },
        { name: 'price', type: 'number', min: 1, required: true },
        { name: 'prep', type: 'number', min: 1, required: true },
        { name: 'rating', type: 'number', min: 0, max: 5, required: true },
      ],
    },
  ],
}

export const Carts: CollectionConfig = {
  slug: 'carts',
  admin: { hidden: true },
  access: { read: owned, create: internal, update: editOwned, delete: deny },
  hooks: {
    beforeValidate: [
      ({ data, operation, req }) => {
        if (data && operation === 'create' && req.user?.collection === 'users')
          data.owner = req.user.id
        return data
      },
    ],
  },
  fields: [
    {
      name: 'owner',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      unique: true,
      access: { update: deny },
    },
    { name: 'items', type: 'json', required: true },
    { name: 'confirmation', type: 'text', access: { read: internal } },
    { name: 'expires', type: 'date' },
    { name: 'signature', type: 'text', access: { read: internal } },
  ],
}

/**
 * Bearer tokens for programmatic clients (MCP, the official evaluation tests).
 *
 * Only a SHA-256 hash of the token is stored, so the database never holds a
 * usable credential; the plaintext is returned once at issue time and never
 * again. Tokens carry an expiry and a revoked flag, and the collection is not
 * readable through the API at all.
 */
export const ApiTokens: CollectionConfig = {
  slug: 'api-tokens',
  admin: { hidden: true },
  access: { read: deny, create: internal, update: internal, delete: internal },
  indexes: [{ fields: ['hash'] }],
  fields: [
    { name: 'hash', type: 'text', required: true, unique: true, index: true },
    { name: 'owner', type: 'relationship', relationTo: 'users', required: true },
    { name: 'label', type: 'text', maxLength: 80 },
    { name: 'expires', type: 'date', required: true },
    { name: 'revoked', type: 'checkbox', defaultValue: false },
    { name: 'lastUsed', type: 'date' },
  ],
}

/**
 * Group orders (bonus): one shared cart that friends add to from a link.
 *
 * The token in the link is the capability, so the collection denies API reads
 * entirely and every route looks the group up by token server-side. Adding an
 * item is validated against the adding person's own diet and allergens; placing
 * the order copies the lines into the owner's cart, so the owner's profile,
 * the budget ceiling and the confirmation flow all still apply unchanged.
 */
export const GroupCarts: CollectionConfig = {
  slug: 'group-carts',
  admin: { hidden: true },
  access: { read: deny, create: internal, update: internal, delete: internal },
  indexes: [{ fields: ['token'] }],
  fields: [
    { name: 'owner', type: 'relationship', relationTo: 'users', required: true },
    { name: 'token', type: 'text', required: true, unique: true, index: true },
    { name: 'title', type: 'text', maxLength: 80 },
    { name: 'city', type: 'select', options: [...cities], required: true },
    { name: 'closed', type: 'checkbox', defaultValue: false },
    {
      name: 'items',
      type: 'array',
      maxRows: 40,
      fields: [
        { name: 'dish_id', type: 'text', required: true },
        { name: 'quantity', type: 'number', required: true, min: 1, max: 50 },
        { name: 'addedBy', type: 'text', required: true, maxLength: 120 },
      ],
    },
  ],
}

export const Preferences: CollectionConfig = {
  slug: 'preferences',
  admin: { hidden: true },
  access: { read: owned, create: internal, update: editOwned, delete: editOwned },
  hooks: {
    beforeValidate: [
      ({ data, operation, req }) => {
        if (data && operation === 'create' && req.user?.collection === 'users')
          data.owner = req.user.id
        return data
      },
    ],
  },
  fields: [
    {
      name: 'owner',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      unique: true,
      access: { update: deny },
    },
    {
      name: 'cuisines',
      type: 'array',
      maxRows: 12,
      fields: [{ name: 'value', type: 'text', required: true, maxLength: 60 }],
    },
    {
      name: 'dislikes',
      type: 'array',
      maxRows: 12,
      fields: [{ name: 'value', type: 'text', required: true, maxLength: 60 }],
    },
    {
      name: 'favouriteDishes',
      type: 'array',
      maxRows: 12,
      fields: [{ name: 'value', type: 'text', required: true, maxLength: 60 }],
    },
    { name: 'minSpice', type: 'number', min: 0, max: 5 },
    { name: 'maxSpice', type: 'number', min: 0, max: 5 },
    { name: 'budgetPerDish', type: 'number', min: 1, max: 50000 },
    { name: 'notes', type: 'textarea', maxLength: 300 },
  ],
}

export const Orders: CollectionConfig = {
  slug: 'orders',
  admin: { hidden: true },
  access: { read: owned, create: internal, update: editOwned, delete: deny },
  hooks: {
    beforeValidate: [
      ({ data, operation, req }) => {
        if (data && operation === 'create' && req.user?.collection === 'users')
          data.owner = req.user.id
        return data
      },
    ],
  },
  fields: [
    {
      name: 'owner',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      index: true,
      access: { update: deny },
    },
    {
      name: 'confirmation',
      type: 'text',
      required: true,
      unique: true,
      access: { read: internal, update: deny },
    },
    { name: 'items', type: 'json', required: true, access: { update: deny } },
    { name: 'total', type: 'number', required: true, access: { update: deny } },
    { name: 'cancelled', type: 'checkbox', defaultValue: false },
  ],
}
