/**
 * ====================================================================
 * PF & Gratuity Hub - Calculation Engine Module
 * File: pf_gratuity/pf_calculation_engine.js
 * Namespace: PFCalculationEngine
 * Description: Implements rigorous mathematical logic:
 *              - Using Months degradation (e.g., July=12 down to June=1)
 *              - Amount × Using Month (Monthly Product)
 *              - Accrued Interest (Default 4%)
 *              - Source Tax Deduction (Default 10%)
 *              - Net Interest and Net Due computations.
 * ====================================================================
 */

(function (window) {
    'use strict';

    const MONTH_NAMES = [
        'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'
    ];

    const PFCalculationEngine = {
        /**
         * Calculate "Using Months" multiplier for a given month within a 12-month fiscal year.
         * For July-June fiscal year (startMonth = 7):
         * July = 12, August = 11, September = 10, ..., June = 1
         * 
         * @param {number|string} month - 1-based month index (1=Jan .. 12=Dec) or month name
         * @param {number} startMonth - Fiscal year start month (default: 7)
         * @returns {number} Using months (1 to 12)
         */
        calculateUsingMonths: function (month, startMonth = 7) {
            let mIndex = 1;
            if (typeof month === 'string') {
                const clean = month.trim().toLowerCase();
                const found = MONTH_NAMES.findIndex(m => m.toLowerCase().startsWith(clean.slice(0, 3)));
                mIndex = found >= 0 ? found + 1 : 1;
            } else {
                mIndex = parseInt(month, 10) || 1;
            }

            // Normalize relative to startMonth
            // If startMonth = 7 (July):
            // July (7): (7 - 7 + 12) % 12 = 0 -> 12 - 0 = 12
            // August (8): (8 - 7 + 12) % 12 = 1 -> 12 - 1 = 11
            // June (6): (6 - 7 + 12) % 12 = 11 -> 12 - 11 = 1
            const offset = (mIndex - startMonth + 12) % 12;
            return 12 - offset;
        },

        /**
         * Calculate Monthly Product = Contribution Amount × Using Months
         * @param {number} amount - Deposit / Contribution amount for that month
         * @param {number} usingMonths - Multiplier months (1 to 12)
         * @returns {number} Product value
         */
        calculateMonthlyProduct: function (amount, usingMonths) {
            const numAmount = parseFloat(amount) || 0;
            const numMonths = parseInt(usingMonths, 10) || 0;
            return numAmount * numMonths;
        },

        /**
         * Calculate Gross Interest from total monthly product sum
         * Formula: (Total Product × Annual Interest Rate) / (12 × 100)
         * 
         * @param {number} totalProduct - Sum of all monthly products (Amount × Months)
         * @param {number} interestRate - Annual interest rate % (e.g. 4.0)
         * @returns {number} Gross interest accrued
         */
        calculateGrossInterest: function (totalProduct, interestRate = 4.0) {
            const product = parseFloat(totalProduct) || 0;
            const rate = parseFloat(interestRate) || 0;
            if (product <= 0 || rate <= 0) return 0;
            return (product * rate) / (12 * 100);
        },

        /**
         * Calculate Statutory Source Tax on accrued interest
         * Formula: Gross Interest × (Tax Rate / 100)
         * 
         * @param {number} grossInterest - Gross interest accrued
         * @param {number} taxRate - Tax deduction rate % (e.g. 10.0)
         * @returns {number} Tax amount to deduct
         */
        calculateTaxDeduction: function (grossInterest, taxRate = 10.0) {
            const interest = parseFloat(grossInterest) || 0;
            const rate = parseFloat(taxRate) || 0;
            if (interest <= 0 || rate <= 0) return 0;
            return interest * (rate / 100);
        },

        /**
         * Calculate Net Interest = Gross Interest - Tax Deduction
         * @param {number} grossInterest 
         * @param {number} taxDeduction 
         * @returns {number} Net interest payable
         */
        calculateNetInterest: function (grossInterest, taxDeduction) {
            const gross = parseFloat(grossInterest) || 0;
            const tax = parseFloat(taxDeduction) || 0;
            return Math.max(0, gross - tax);
        },

        /**
         * Calculate Gratuity Amount based on institutional service policy
         * Formula: Last Basic Salary × Completed Years of Service × Rate Multiplier
         * 
         * @param {number} lastBasic - Last basic salary
         * @param {number} serviceYears - Completed full years of service
         * @param {number} rateMultiplier - Multiplier per year (default: 1.0)
         * @param {number} minYearsRequired - Minimum qualifying threshold (default: 5)
         * @returns {number} Gratuity amount
         */
        calculateGratuity: function (lastBasic, serviceYears, rateMultiplier = 1.0, minYearsRequired = 5) {
            const basic = parseFloat(lastBasic) || 0;
            const years = parseFloat(serviceYears) || 0;
            if (years < minYearsRequired || basic <= 0) return 0;
            return basic * years * rateMultiplier;
        },

        /**
         * Calculate Total Net Due
         * Formula: Total Principal (Employee + Employer) + Net Interest + Gratuity
         * 
         * @param {Object} params
         * @returns {number} Total Net Due
         */
        calculateNetDue: function (params = {}) {
            const employeeContribution = parseFloat(params.employeeContribution) || 0;
            const employerContribution = parseFloat(params.employerContribution) || 0;
            const netInterest = parseFloat(params.netInterest) || 0;
            const gratuity = parseFloat(params.gratuity) || 0;
            return employeeContribution + employerContribution + netInterest + gratuity;
        },

        /**
         * Process a complete fiscal statement for an employee across 12 monthly contribution rows
         * 
         * @param {Array<Object>} monthlyRows - Array of monthly contribution records
         * @param {Object} options - Custom rate overrides (interestRate, taxRate, etc.)
         * @returns {Object} Complete statement with row-level breakdown & aggregated totals
         */
        processEmployeeYearlyLedger: function (monthlyRows, options = {}) {
            const settings = window.PFSettings ? window.PFSettings.getSettings() : {};
            const interestRate = options.interestRate !== undefined ? options.interestRate : (settings.interestRate || 4.0);
            const taxRate = options.taxRate !== undefined ? options.taxRate : (settings.taxRate || 10.0);
            const fiscalStartMonth = options.fiscalYearStartMonth || (settings.fiscalYearStartMonth || 7);
            const matchRatio = options.employerContributionRatio !== undefined ? options.employerContributionRatio : (settings.employerContributionRatio || 100);

            let totalEmployeeShare = 0;
            let totalEmployerShare = 0;
            let totalPrincipal = 0;
            let totalProduct = 0;

            const processedRows = (monthlyRows || []).map((row, idx) => {
                const month = row.month || (idx + 1);
                const basic = parseFloat(row.basicSalary) || 0;
                const empShare = parseFloat(row.employeeShare !== undefined ? row.employeeShare : row.amount) || 0;
                const orgShare = parseFloat(row.employerShare !== undefined ? row.employerShare : (empShare * (matchRatio / 100))) || 0;
                const totalMonthContribution = empShare + orgShare;

                const usingMonths = this.calculateUsingMonths(month, fiscalStartMonth);
                const product = this.calculateMonthlyProduct(totalMonthContribution, usingMonths);

                totalEmployeeShare += empShare;
                totalEmployerShare += orgShare;
                totalPrincipal += totalMonthContribution;
                totalProduct += product;

                return {
                    sl: idx + 1,
                    month: row.monthName || (typeof month === 'string' ? month : MONTH_NAMES[month - 1] || `Month ${month}`),
                    monthIndex: month,
                    basicSalary: basic,
                    employeeShare: empShare,
                    employerShare: orgShare,
                    totalMonthlyContribution: totalMonthContribution,
                    usingMonths: usingMonths,
                    product: product,
                    status: row.status || 'Verified'
                };
            });

            // Mathematical Aggregations
            const grossInterest = this.calculateGrossInterest(totalProduct, interestRate);
            const taxDeduction = this.calculateTaxDeduction(grossInterest, taxRate);
            const netInterest = this.calculateNetInterest(grossInterest, taxDeduction);

            // Gratuity computation if service info provided
            const gratuity = options.serviceYears 
                ? this.calculateGratuity(options.lastBasicSalary || 0, options.serviceYears, settings.gratuityRatePerYear, settings.minServiceYearsGratuity)
                : (parseFloat(options.gratuityAmount) || 0);

            const netDue = this.calculateNetDue({
                employeeContribution: totalEmployeeShare,
                employerContribution: totalEmployerShare,
                netInterest: netInterest,
                gratuity: gratuity
            });

            return {
                rows: processedRows,
                summary: {
                    totalEmployeeShare: Math.round(totalEmployeeShare * 100) / 100,
                    totalEmployerShare: Math.round(totalEmployerShare * 100) / 100,
                    totalPrincipal: Math.round(totalPrincipal * 100) / 100,
                    totalProduct: Math.round(totalProduct * 100) / 100,
                    interestRate: interestRate,
                    grossInterest: Math.round(grossInterest * 100) / 100,
                    taxRate: taxRate,
                    taxDeduction: Math.round(taxDeduction * 100) / 100,
                    netInterest: Math.round(netInterest * 100) / 100,
                    gratuity: Math.round(gratuity * 100) / 100,
                    netDue: Math.round(netDue * 100) / 100
                }
            };
        }
    };

    window.PFCalculationEngine = PFCalculationEngine;
})(window);
